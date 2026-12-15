'use client'
import { useCallback, useEffect, useRef, type CSSProperties } from 'react'
import type { Asset, ExplorerOptions, GonjaClient, Location, PickerOptions } from '@gonja/ui'

export type {
  Asset,
  ClientOptions,
  ExplorerOptions,
  GonjaClient,
  Locale,
  Location,
  PickerOptions,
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
 * explorer after hydration.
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
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const hasSelect = !!onSelect
  const locationId = locationKey(location)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    let dispose: (() => void) | undefined
    let cancelled = false
    void loadUi().then((ui) => {
      if (cancelled) return
      dispose = ui.mountExplorer(element, client, {
        locale,
        location,
        prefix,
        onSelect: hasSelect ? (asset) => onSelectRef.current?.(asset) : undefined,
      })
    })
    return () => {
      cancelled = true
      dispose?.()
    }
    // The location object is compared by value through locationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, locale, locationId, prefix, hasSelect])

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
): Promise<Asset[] | null> {
  if (typeof window === 'undefined') return null
  const ui = await loadUi()
  return ui.openPicker(client, options)
}

export interface GonjaPickerModalProps extends Omit<PickerOptions, 'signal'> {
  client: GonjaClient
  open: boolean
  onClose: (selection: Asset[] | null) => void
}

/** Takes a snapshot of the picker options each time it opens. */
export function GonjaPickerModal({ client, open, onClose, ...options }: GonjaPickerModalProps) {
  const latest = useRef({ options, onClose })
  latest.current = { options, onClose }
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void client.openPicker({ ...latest.current.options, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) latest.current.onClose(result)
    })
    return () => controller.abort()
  }, [client, open])
  return null
}
