'use client'
import { useCallback, useEffect, useRef, type CSSProperties } from 'react'
import type {
  ExplorerHandle,
  ExplorerOptions,
  GonjaClient,
  Location,
  PickerOptions,
  PickerRequest,
  SelectedAsset,
} from '@gonja/ui'

export type {
  Asset,
  ClientOptions,
  ExplorerHandle,
  ExplorerOptions,
  GonjaClient,
  Locale,
  Location,
  PickerOptions,
  SelectedAsset,
  Target,
} from '@gonja/ui'

/** Loads the browser-only UI bundle lazily so server rendering never touches the DOM. */
const loadUi = () => import('@gonja/ui')

export interface GonjaExplorerProps extends ExplorerOptions {
  client: GonjaClient
  className?: string
  style?: CSSProperties
  /** Height of the explorer surface. Defaults to 640px when no style height is given. */
  height?: number | string
}

const locationKey = (location?: Location) =>
  location ? `${location.profileId}\u0000${location.bucket}` : ''

/**
 * Embeds the Gonja explorer. Renders an empty container on the server and mounts the Shadow DOM
 * explorer after hydration. Locale and `onSelect` changes update the mounted explorer in place;
 * only a new client, location or prefix remounts it.
 */
export function GonjaExplorer({
  client,
  className,
  style,
  height,
  locale,
  location,
  prefix,
  onSelect,
}: GonjaExplorerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const handle = useRef<ExplorerHandle | null>(null)
  const latest = useRef({ locale, onSelect })
  latest.current = { locale, onSelect }
  const locationId = locationKey(location)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    let cancelled = false
    void loadUi().then((ui) => {
      if (cancelled) return
      // Props may have changed while the bundle loaded, so mount with the latest ones.
      handle.current = ui.mountExplorer(element, client, {
        locale: latest.current.locale,
        location,
        prefix,
        onSelect: latest.current.onSelect,
      })
    })
    return () => {
      cancelled = true
      handle.current?.()
      handle.current = null
    }
    // The location object is compared by value through locationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, locationId, prefix])

  useEffect(() => {
    handle.current?.update({ locale })
  }, [locale])
  useEffect(() => {
    handle.current?.update({ onSelect })
  }, [onSelect])

  return (
    <div
      ref={ref}
      className={className}
      data-gonja-root=""
      style={{ height: height ?? (style?.height === undefined ? 640 : undefined), ...style }}
    />
  )
}

/** Returns a stable function that opens the modal picker. Safe to call only in the browser. */
export function useGonjaPicker(client: GonjaClient) {
  return useCallback((options?: PickerOptions) => openGonjaPicker(client, options), [client])
}

/** Opens the modal picker; resolves to `null` on the server or when the user cancels. */
export async function openGonjaPicker(
  client: GonjaClient,
  options?: PickerOptions,
): Promise<SelectedAsset[] | null> {
  if (typeof window === 'undefined') return null
  const ui = await loadUi()
  return ui.openPicker(client, options)
}

export interface GonjaPickerModalProps extends Omit<PickerOptions, 'signal'> {
  client: GonjaClient
  open: boolean
  onClose: (selection: SelectedAsset[] | null) => void
}

/**
 * Takes a snapshot of the picker options each time it opens. Locale and `onSelect` changes reach
 * the open picker in place.
 */
export function GonjaPickerModal({ client, open, onClose, ...options }: GonjaPickerModalProps) {
  const latest = useRef({ options, onClose })
  latest.current = { options, onClose }
  const request = useRef<PickerRequest | null>(null)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void loadUi().then((ui) => {
      if (controller.signal.aborted) return
      const pending = ui.openPicker(client, {
        ...latest.current.options,
        onSelect: (asset) => latest.current.options.onSelect?.(asset),
        signal: controller.signal,
      })
      request.current = pending
      void pending.then((result) => {
        if (!controller.signal.aborted) latest.current.onClose(result)
      })
    })
    return () => {
      controller.abort()
      request.current = null
    }
  }, [client, open])
  useEffect(() => {
    request.current?.update({ locale: options.locale })
  }, [options.locale])
  return null
}
