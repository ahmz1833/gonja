import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  Check,
  CircleCheck,
  CircleExclamationPoint,
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileType,
  FileVideoCamera,
  Folder,
  Info,
  LoaderCircle,
  Minus,
  TriangleExclamationPoint,
  X,
} from 'lucide-preact'
import type { Asset, Target } from '@gonja/core/contracts'
import { useApp, type IconType, type MenuAnchor, type MenuEntry, type ToastTone } from './context.js'
import { canThumbnail, extension, kindOf, type Kind } from './util.js'

export const KIND_ICONS: Record<Kind, IconType> = {
  folder: Folder,
  image: FileImage,
  video: FileVideoCamera,
  audio: FileMusic,
  pdf: FileText,
  text: FileText,
  code: FileCode,
  archive: FileArchive,
  sheet: FileSpreadsheet,
  font: FileType,
  other: File,
}

/** Keys, paths, URLs and MIME types are always isolated left-to-right. */
export function Ltr({
  children,
  class: cls = '',
  title,
}: {
  children: ComponentChildren
  class?: string
  title?: string
}) {
  return (
    <bdi dir="ltr" class={`ltr ${cls}`} title={title}>
      {children}
    </bdi>
  )
}

export function Name({
  children,
  class: cls = '',
  title,
}: {
  children: ComponentChildren
  class?: string
  title?: string
}) {
  return (
    <bdi dir="ltr" class={`ltr ${cls}`} title={title}>
      {children}
    </bdi>
  )
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <LoaderCircle size={size} class="spin" aria-hidden="true" />
}

export function Checkbox({
  checked,
  onChange,
  label,
  round,
  mixed,
}: {
  checked: boolean
  onChange: (event: MouseEvent) => void
  label: string
  round?: boolean
  mixed?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      class={`checkbox${round ? ' round' : ''}`}
      aria-checked={mixed ? 'mixed' : checked}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation()
        onChange(event)
      }}
      onDblClick={(event) => event.stopPropagation()}
    >
      {mixed ? (
        <Minus size={13} strokeWidth={3} />
      ) : checked ? (
        <Check size={13} strokeWidth={3} />
      ) : null}
    </button>
  )
}

export function IconButton({
  icon: Icon,
  label,
  onClick,
  size = 18,
  small,
  danger,
  disabled,
  class: cls = '',
}: {
  icon: IconType
  label: string
  onClick: (event: MouseEvent) => void
  size?: number
  small?: boolean
  danger?: boolean
  disabled?: boolean
  class?: string
}) {
  return (
    <button
      type="button"
      class={`icon-btn${small ? ' sm' : ''}${danger ? ' danger' : ''} ${cls}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation()
        onClick(event)
      }}
    >
      <Icon size={size} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}

export function Empty({
  icon: Icon,
  title,
  text,
  action,
  compact,
  tone,
}: {
  icon: IconType
  title: string
  text?: string
  action?: ComponentChildren
  compact?: boolean
  tone?: 'error'
}) {
  return (
    <div
      class={`empty${compact ? ' compact' : ''}${tone ? ` ${tone}` : ''}`}
      role={tone === 'error' ? 'alert' : undefined}
    >
      <div class="empty-art">
        <Icon size={28} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <div class="empty-title">{title}</div>
      {text && <div class="empty-text">{text}</div>}
      {action}
    </div>
  )
}

export function Notice({
  tone,
  children,
}: {
  tone?: 'warning' | 'danger' | 'success'
  children: ComponentChildren
}) {
  const Icon = tone === 'success' ? CircleCheck : tone ? TriangleExclamationPoint : Info
  return (
    <div class={`notice ${tone ?? ''}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon size={16} aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}

export function Progress({
  value,
  tone,
  label,
}: {
  value: number | null
  tone?: 'success' | 'danger'
  label?: string
}) {
  const indeterminate = value === null
  return (
    <div
      class={`progress${indeterminate ? ' indeterminate' : ''}${tone ? ` ${tone}` : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(value)}
    >
      <span style={{ width: `${indeterminate ? 35 : Math.max(2, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
  id,
}: {
  label: string
  hint?: ComponentChildren
  error?: string | null
  children: ComponentChildren
  id?: string
}) {
  return (
    <label class="field" for={id}>
      <span class="field-label">{label}</span>
      {children}
      {error ? (
        <span class="field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span class="field-hint">{hint}</span>
      ) : null}
    </label>
  )
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}) {
  return (
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

export function KindIcon({
  asset,
  size = 18,
}: {
  asset: Pick<Asset, 'key' | 'contentType'>
  size?: number
}) {
  const Icon = KIND_ICONS[kindOf(asset)]
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />
}

/** Lazily signs and loads an image preview once the element scrolls into view. */
export function useVisiblePreview(
  target: Target & { etag?: string; size: number; contentType?: string },
  enabled: boolean,
) {
  const { previews, can } = useApp()
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const allowed = enabled && can('object:read') && canThumbnail(target)
  useEffect(() => {
    setUrl(null)
    setFailed(false)
    if (!allowed || !ref.current) return
    let alive = true
    const element = ref.current
    const load = () =>
      previews.get(target, target.etag).then(
        (value) => {
          if (alive) setUrl(value)
        },
        () => {
          if (alive) setFailed(true)
        },
      )
    if (typeof IntersectionObserver === 'undefined') {
      load()
      return () => {
        alive = false
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          load()
        }
      },
      { rootMargin: '240px' },
    )
    observer.observe(element)
    return () => {
      alive = false
      observer.disconnect()
    }
  }, [allowed, target.profileId, target.bucket, target.key, target.etag])
  return { ref, url, failed, allowed }
}

export function Thumb({ asset }: { asset: Asset }) {
  const { ref, url, failed, allowed } = useVisiblePreview(asset, true)
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  useLayoutEffect(() => {
    setLoaded(false)
    setBroken(false)
  }, [url])
  const kind = kindOf(asset)
  const showImage = allowed && !failed && !broken
  const ext = extension(asset.key)
  const svgLike = /svg|icon/.test(asset.contentType ?? '') || ext === 'svg' || ext === 'ico'
  return (
    <div ref={ref} class={`thumb tone-${kind}${showImage && !loaded ? ' loading' : ''}`}>
      {showImage && url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          class={`${loaded ? 'loaded' : ''}${svgLike ? ' contain' : ''}`}
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      ) : !showImage || failed || broken ? (
        <div class="type-art">
          <div class="type-badge">
            <KindIcon asset={asset} size={26} />
          </div>
          {ext && <span class="type-ext">{ext.slice(0, 6)}</span>}
        </div>
      ) : null}
    </div>
  )
}

export function MiniThumb({
  asset,
}: {
  asset:
    Asset | { key: string; contentType?: string; size?: number; profileId?: string; bucket?: string }
}) {
  const isAsset = 'etag' in asset
  const { ref, url } = useVisiblePreview(
    isAsset ? (asset as Asset) : { profileId: '', bucket: '', key: asset.key, size: 0 },
    isAsset,
  )
  const [loaded, setLoaded] = useState(false)
  useLayoutEffect(() => setLoaded(false), [url])
  return (
    <div ref={ref} class={`mini tone-${kindOf(asset)}`}>
      <KindIcon asset={asset} size={17} />
      {url && (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          class={loaded ? 'loaded' : ''}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
        />
      )}
    </div>
  )
}

/* ---------------- Overlays ---------------- */

export function Dialog({
  title,
  description,
  icon: Icon,
  tone,
  onClose,
  children,
  footer,
  wide,
  busy,
  labelledBy,
}: {
  title: ComponentChildren
  description?: ComponentChildren
  icon?: IconType
  tone?: 'danger'
  onClose: () => void
  children?: ComponentChildren
  footer?: ComponentChildren
  wide?: boolean
  busy?: boolean
  labelledBy?: string
}) {
  const { t } = useApp()
  const panel = useRef<HTMLDivElement>(null)
  const headingId = useRef(labelledBy ?? `dlg-${Math.random().toString(36).slice(2, 8)}`).current
  useEffect(() => {
    const previous = (panel.current?.getRootNode() as ShadowRoot | Document | undefined)
      ?.activeElement as HTMLElement | null
    const focusTarget = panel.current?.querySelector<HTMLElement>(
      '[data-autofocus], input:not([type=hidden]):not([readonly]), textarea, select, .dialog-foot .btn.primary, .dialog-foot .btn.danger, .dialog-foot .btn',
    )
    focusTarget?.focus()
    if (focusTarget instanceof HTMLInputElement && focusTarget.type === 'text') focusTarget.select()
    return () => previous?.focus?.()
  }, [])
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation()
      onClose()
    }
    if (event.key === 'Tab' && panel.current) {
      const focusables = [
        ...panel.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ]
      if (!focusables.length) return
      const root = panel.current.getRootNode() as ShadowRoot | Document
      const first = focusables[0]!,
        last = focusables[focusables.length - 1]!
      if (event.shiftKey && root.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && root.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }
  return (
    <div
      class="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        class={`dialog${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
      >
        <div class="dialog-head">
          {Icon && (
            <div class={`dialog-icon${tone ? ` ${tone}` : ''}`}>
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            </div>
          )}
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <h2 class="dialog-title" id={headingId}>
              {title}
            </h2>
            {description && <p class="dialog-desc">{description}</p>}
          </div>
          <IconButton
            icon={X}
            label={t('close')}
            small
            onClick={() => !busy && onClose()}
            disabled={busy}
          />
        </div>
        {children && <div class="dialog-body">{children}</div>}
        {footer && <div class="dialog-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  icon,
  danger = true,
  children,
}: {
  title: ComponentChildren
  body?: ComponentChildren
  confirmLabel: string
  onConfirm: () => Promise<void> | void
  onClose: () => void
  icon?: IconType
  danger?: boolean
  children?: ComponentChildren
}) {
  const { t } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (e) {
      setError((e as Error).message || t('error'))
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={title}
      description={body}
      icon={icon}
      tone={danger ? 'danger' : undefined}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" class="btn" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            type="button"
            class={`btn ${danger ? 'danger' : 'primary'}`}
            onClick={submit}
            disabled={busy}
            data-autofocus
          >
            {busy && <Spinner size={15} />}
            {confirmLabel}
          </button>
        </>
      }
    >
      {children || error ? (
        <>
          {children}
          {error && <Notice tone="danger">{error}</Notice>}
        </>
      ) : null}
    </Dialog>
  )
}

export function Menu({
  anchor,
  entries,
  onClose,
}: {
  anchor: MenuAnchor
  entries: MenuEntry[]
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const rect =
      anchor instanceof HTMLElement
        ? anchor.getBoundingClientRect()
        : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }
    const rtl = getComputedStyle(menu).direction === 'rtl'
    const width = menu.offsetWidth,
      height = menu.offsetHeight
    let left =
      anchor instanceof HTMLElement
        ? rtl
          ? rect.left
          : rect.right - width
        : rtl
          ? rect.left - width
          : rect.left
    let top = rect.bottom + 4
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4)
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
    setPosition({ top, left })
    menu.querySelector<HTMLElement>('.menu-item:not(:disabled)')?.focus()
  }, [anchor])
  useEffect(() => {
    const root = ref.current?.getRootNode() as ShadowRoot | Document
    const onDown = (event: Event) => {
      if (!event.composedPath().includes(ref.current!)) onClose()
    }
    const onScroll = (event: Event) => {
      if (!event.composedPath().includes(ref.current!)) onClose()
    }
    root.addEventListener('mousedown', onDown, true)
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      root.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [onClose])
  const onKeyDown = (event: KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('.menu-item:not(:disabled)') ?? [])]
    const root = ref.current?.getRootNode() as ShadowRoot
    const index = items.indexOf(root.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      items[(index + 1) % items.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      items[(index - 1 + items.length) % items.length]?.focus()
    } else if (event.key === 'Tab') onClose()
  }
  return (
    <div
      ref={ref}
      class="menu"
      role="menu"
      style={
        position
          ? { top: `${position.top}px`, left: `${position.left}px` }
          : { visibility: 'hidden', top: '0px', left: '0px' }
      }
      onKeyDown={onKeyDown}
    >
      {entries.map((entry, index) => {
        if (entry === 'separator') return <div key={index} class="menu-sep" role="separator" />
        if ('heading' in entry)
          return (
            <div key={index} class="menu-label">
              {entry.heading}
            </div>
          )
        const Icon = entry.icon
        return (
          <button
            key={index}
            type="button"
            class={`menu-item${entry.danger ? ' danger' : ''}`}
            role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={entry.checked === undefined ? undefined : entry.checked}
            disabled={entry.disabled}
            onClick={() => {
              onClose()
              entry.onSelect()
            }}
          >
            {Icon ? (
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <span style={{ width: '16px' }} />
            )}
            <span class="truncate">{entry.label}</span>
            {entry.checked && <Check size={15} class="check" aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}

export interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} class={`toast ${item.tone}`}>
          {item.tone === 'success' ? (
            <CircleCheck size={17} />
          ) : item.tone === 'error' ? (
            <CircleExclamationPoint size={17} />
          ) : (
            <Info size={17} />
          )}
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  )
}

export function stop(event: JSX.TargetedEvent | Event) {
  event.stopPropagation()
}
