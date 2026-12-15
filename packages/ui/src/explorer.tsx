import { render } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Boxes, X } from 'lucide-preact'
import type { Asset } from '@gonja/core/contracts'
import type {
  ExplorerHandle,
  ExplorerOptions,
  ExplorerUpdate,
  GonjaClient,
  Locale,
  PickerOptions,
  PickerRequest,
  SelectedAsset,
} from './contracts.js'
import { App } from './app.js'
import { createI18n } from './i18n.js'
import { THEME_TOKENS, styles } from './styles.js'
import { describeAssets } from './selected.js'
import { basename } from './util.js'

let sharedSheet: CSSStyleSheet | null = null

function attachStyles(shadow: ShadowRoot) {
  try {
    if (
      'adoptedStyleSheets' in shadow &&
      typeof CSSStyleSheet !== 'undefined' &&
      'replaceSync' in CSSStyleSheet.prototype
    ) {
      if (!sharedSheet) {
        sharedSheet = new CSSStyleSheet()
        sharedSheet.replaceSync(styles)
      }
      shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sharedSheet]
      return
    }
  } catch {
    /* fall back to a style element */
  }
  const style = document.createElement('style')
  style.textContent = styles
  shadow.appendChild(style)
}

function createShell(host: HTMLElement) {
  const shadow = host.attachShadow({ mode: 'open' })
  attachStyles(shadow)
  const shell = document.createElement('div')
  shell.className = 'shell'
  shadow.appendChild(shell)
  return { shadow, shell }
}

function applyLocale(shell: HTMLElement, locale: Locale) {
  const dir = locale === 'fa' ? 'rtl' : 'ltr'
  const previous = shell.getAttribute('dir')
  if (previous && previous !== dir) {
    shell.setAttribute('data-switching', '')
    requestAnimationFrame(() => requestAnimationFrame(() => shell.removeAttribute('data-switching')))
  }
  shell.setAttribute('dir', dir)
  shell.setAttribute('lang', locale)
}

/**
 * Renders the full asset explorer into `root`. Returns a handle that unmounts it when called and
 * whose `update` changes the locale or `onSelect` in place.
 */
export function mountExplorer(
  root: HTMLElement,
  client: GonjaClient,
  options: ExplorerOptions = {},
): ExplorerHandle {
  const host = document.createElement('div')
  host.setAttribute('data-gonja', 'explorer')
  host.style.cssText = 'display:block;height:100%;min-height:inherit;'
  root.appendChild(host)
  const { shadow, shell } = createShell(host)
  let pinned = options.locale
  let onSelect = options.onSelect
  let disposed = false
  // Rendering into the same container diffs in place, so folder, selection and scroll survive.
  const paint = () => {
    if (disposed) return
    const locale = pinned ?? client.locale
    applyLocale(shell, locale)
    render(
      <App
        client={client}
        mode="explorer"
        locale={locale}
        options={{ ...options, onSelect }}
        shadow={shadow}
      />,
      shell,
    )
  }
  const unsubscribe = client.onLocaleChange(() => {
    if (pinned === undefined) paint()
  })
  paint()
  const dispose = () => {
    if (disposed) return
    disposed = true
    unsubscribe()
    render(null, shell)
    host.remove()
  }
  return Object.assign(dispose, {
    update(next: ExplorerUpdate) {
      if ('locale' in next) pinned = next.locale
      if ('onSelect' in next) onSelect = next.onSelect
      paint()
    },
  })
}

function copyTheme(source: HTMLElement | undefined, host: HTMLElement) {
  if (!source) return
  const computed = getComputedStyle(source)
  for (const token of THEME_TOKENS) {
    const value = computed.getPropertyValue(token).trim()
    if (value) host.style.setProperty(token, value)
  }
  if (!computed.getPropertyValue('--gonja-font-sans').trim() && computed.fontFamily)
    host.style.setProperty('--gonja-font-sans', computed.fontFamily)
  if (
    computed.colorScheme &&
    computed.colorScheme !== 'normal' &&
    !computed.getPropertyValue('--gonja-color-scheme').trim()
  ) {
    host.style.setProperty('--gonja-color-scheme', computed.colorScheme)
  }
}

/**
 * Opens a modal asset picker. Resolves with the chosen assets, or `null` when dismissed. The
 * returned promise has `update` for changing the locale or `onSelect` of the open picker.
 */
export function openPicker(client: GonjaClient, options: PickerOptions = {}): PickerRequest {
  let pinned = options.locale
  let onSelect = options.onSelect
  let paint = () => {}
  const result = new Promise<SelectedAsset[] | null>((resolve) => {
    if (options.signal?.aborted || typeof document === 'undefined') return resolve(null)
    const host = document.createElement('div')
    host.setAttribute('data-gonja', 'picker')
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:block;'
    copyTheme(options.themeRoot ?? client.options.themeRoot, host)
    document.body.appendChild(host)
    const { shadow, shell } = createShell(host)
    const previousFocus = document.activeElement as HTMLElement | null
    const html = document.documentElement
    const previousOverflow = html.style.overflow
    html.style.overflow = 'hidden'
    let settled = false
    const unsubscribe = client.onLocaleChange(() => {
      if (pinned === undefined) paint()
    })
    const cancel = () => finish(null)
    const finish = (assets: Asset[] | null) => {
      if (settled) return
      settled = true
      unsubscribe()
      options.signal?.removeEventListener('abort', cancel)
      render(null, shell)
      host.remove()
      html.style.overflow = previousOverflow
      previousFocus?.focus?.()
      if (!assets) return resolve(null)
      void describeAssets(client, assets).then((selected) => {
        resolve(selected)
        if (onSelect) for (const asset of selected) onSelect(asset)
      })
    }
    options.signal?.addEventListener('abort', cancel, { once: true })
    paint = () => {
      if (settled) return
      const locale = pinned ?? client.locale
      applyLocale(shell, locale)
      render(
        <PickerShell
          client={client}
          locale={locale}
          options={{ ...options, onSelect }}
          shadow={shadow}
          onDone={finish}
        />,
        shell,
      )
    }
    paint()
  })
  return Object.assign(result, {
    update(next: ExplorerUpdate) {
      if ('locale' in next) pinned = next.locale
      if ('onSelect' in next) onSelect = next.onSelect
      paint()
    },
  })
}

function PickerShell({
  client,
  locale,
  options,
  shadow,
  onDone,
}: {
  client: GonjaClient
  locale: Locale
  options: PickerOptions
  shadow: ShadowRoot
  onDone: (assets: Asset[] | null) => void
}) {
  const { t } = useMemo(() => createI18n(locale), [locale])
  const separator = t('separator')
  const [acceptedOnly, setAcceptedOnly] = useState(true)
  const [picked, setPicked] = useState<Map<string, Asset>>(new Map())
  const dialog = useRef<HTMLDialogElement>(null)
  const multiple = !!options.multiple
  const title = options.title ?? (multiple ? t('pickerTitleMultiple') : t('pickerTitle'))
  const accept = options.accept?.trim() || undefined
  const selected = [...picked.values()]

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  const pick = useMemo(
    () => ({
      multiple,
      accept,
      acceptedOnly,
      setAcceptedOnly,
      picked,
      setPicked,
      confirm: (assets: Asset[]) => onDone(assets),
    }),
    [multiple, accept, acceptedOnly, picked],
  )

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      onDone(null)
    }
  }

  return (
    <dialog
      ref={dialog}
      class="picker-overlay"
      aria-labelledby="gonja-picker-title"
      onCancel={(event) => {
        event.preventDefault()
        onDone(null)
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onDone(null)
      }}
      onKeyDown={onKeyDown}
    >
      <div class="picker-dialog" tabIndex={-1} style={{ outline: 'none' }}>
        <div class="picker-top">
          <div class="brand-mark" aria-hidden="true">
            <Boxes size={17} strokeWidth={2} />
          </div>
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <h2 id="gonja-picker-title" class="truncate">
              {title}
            </h2>
            {accept && (
              <div class="accept truncate">
                {t('acceptHint', { types: '' })}
                <bdi dir="ltr" class="ltr mono">
                  {accept}
                </bdi>
              </div>
            )}
          </div>
          <button
            type="button"
            class="icon-btn"
            aria-label={t('close')}
            title={t('close')}
            onClick={() => onDone(null)}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>
        <div class="picker-body">
          <App
            client={client}
            mode="picker"
            locale={locale}
            options={options}
            shadow={shadow}
            pick={pick}
          />
        </div>
        <div class="picker-foot">
          <div class="summary">
            {selected.length === 0 ? (
              <span>{t('nothingSelected')}</span>
            ) : (
              <>
                <span class="chip accent num">{t('selected', { count: selected.length })}</span>
                <bdi dir="ltr" class="truncate">
                  <strong>
                    {selected
                      .slice(0, 3)
                      .map((asset) => basename(asset.key))
                      .join(separator)}
                  </strong>
                  {selected.length > 3 ? ' …' : ''}
                </bdi>
                {multiple && (
                  <button type="button" class="btn ghost sm" onClick={() => setPicked(new Map())}>
                    {t('clearSelection')}
                  </button>
                )}
              </>
            )}
          </div>
          <button type="button" class="btn" onClick={() => onDone(null)}>
            {t('cancel')}
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={!selected.length}
            onClick={() => onDone(selected)}
          >
            {selected.length > 1 ? t('selectFiles', { count: selected.length }) : t('selectFiles_one')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
