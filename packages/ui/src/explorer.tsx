import { render } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Boxes, X } from 'lucide-preact'
import type { Asset } from '@gonja/core/contracts'
import type { ExplorerOptions, GonjaClient, Locale, PickerOptions } from './contracts.js'
import { App } from './app.js'
import { createI18n } from './i18n.js'
import { THEME_TOKENS, styles } from './styles.js'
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

function createShell(host: HTMLElement, locale: Locale) {
  const shadow = host.attachShadow({ mode: 'open' })
  attachStyles(shadow)
  const shell = document.createElement('div')
  shell.className = 'shell'
  shell.setAttribute('dir', locale === 'fa' ? 'rtl' : 'ltr')
  shell.setAttribute('lang', locale)
  shadow.appendChild(shell)
  return { shadow, shell }
}

/** Renders the full asset explorer into `root`. Returns a function that unmounts it. */
export function mountExplorer(
  root: HTMLElement,
  client: GonjaClient,
  options: ExplorerOptions = {},
): () => void {
  const locale = options.locale ?? client.options.locale ?? 'en'
  const host = document.createElement('div')
  host.setAttribute('data-gonja', 'explorer')
  host.style.cssText = 'display:block;height:100%;min-height:inherit;'
  root.appendChild(host)
  const { shadow, shell } = createShell(host, locale)
  render(<App client={client} mode="explorer" options={options} shadow={shadow} />, shell)
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    render(null, shell)
    host.remove()
  }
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

/** Opens a modal asset picker. Resolves with the chosen assets, or `null` when dismissed. */
export function openPicker(client: GonjaClient, options: PickerOptions = {}): Promise<Asset[] | null> {
  if (options.signal?.aborted || typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const locale = options.locale ?? client.options.locale ?? 'en'
    const host = document.createElement('div')
    host.setAttribute('data-gonja', 'picker')
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:block;'
    copyTheme(options.themeRoot ?? client.options.themeRoot, host)
    document.body.appendChild(host)
    const { shadow, shell } = createShell(host, locale)
    const previousFocus = document.activeElement as HTMLElement | null
    const html = document.documentElement
    const previousOverflow = html.style.overflow
    html.style.overflow = 'hidden'
    let settled = false
    const cancel = () => finish(null)
    const finish = (assets: Asset[] | null) => {
      if (settled) return
      settled = true
      options.signal?.removeEventListener('abort', cancel)
      render(null, shell)
      host.remove()
      html.style.overflow = previousOverflow
      previousFocus?.focus?.()
      resolve(assets)
      if (assets && options.onSelect) for (const asset of assets) options.onSelect(asset)
    }
    options.signal?.addEventListener('abort', cancel, { once: true })
    render(<PickerShell client={client} options={options} shadow={shadow} onDone={finish} />, shell)
  })
}

function PickerShell({
  client,
  options,
  shadow,
  onDone,
}: {
  client: GonjaClient
  options: PickerOptions
  shadow: ShadowRoot
  onDone: (assets: Asset[] | null) => void
}) {
  const locale = options.locale ?? client.options.locale ?? 'en'
  const { t } = useMemo(() => createI18n(locale), [locale])
  const separator = t('separator')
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
      picked,
      setPicked,
      confirm: (assets: Asset[]) => onDone(assets),
    }),
    [multiple, accept, picked],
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
          <App client={client} mode="picker" options={options} shadow={shadow} pick={pick} />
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
