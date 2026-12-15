import type { Action, Asset, Input, Location, Output, Target } from '@gonja/core/contracts'
export type { Asset, Target, Location } from '@gonja/core/contracts'
export type Locale = 'en' | 'fa'
/**
 * An asset handed to a host. `mimeType` is the stored content type, or
 * `application/octet-stream` when the object has none. `size` is always present, and
 * `publicUrl` is present when the bucket has a public base URL.
 */
export type SelectedAsset = Asset & { mimeType: string }
export interface ClientOptions {
  baseUrl: string
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
  location?: Location
  prefix?: string
  /** Initial value of `client.locale`. Defaults to `'en'`. */
  locale?: Locale
  multipartThreshold?: number
  partSize?: number
  concurrency?: number
  themeRoot?: HTMLElement
}
export interface ExplorerOptions {
  /** Pins this surface to a locale. When omitted, the surface follows `client.locale` live. */
  locale?: Locale
  location?: Location
  prefix?: string
  onSelect?: (asset: SelectedAsset) => void
}
export type ExplorerUpdate = Partial<Pick<ExplorerOptions, 'locale' | 'onSelect'>>
/**
 * Disposes the explorer when called. `update` changes the locale or selection callback in place.
 * Passing `locale: undefined` unpins the locale so the explorer follows the client again.
 */
export type ExplorerHandle = (() => void) & { update(options: ExplorerUpdate): void }
export interface PickerOptions extends ExplorerOptions {
  signal?: AbortSignal
  accept?: string
  multiple?: boolean
  title?: string
  themeRoot?: HTMLElement
}
/** The pending result of `openPicker`, with `update` for changing an open picker in place. */
export type PickerRequest = Promise<SelectedAsset[] | null> & { update(options: ExplorerUpdate): void }
export interface UploadOptions extends Partial<Target> {
  signal?: AbortSignal
  overwrite?: boolean
}
export interface ResolveOptions {
  mode?: 'public' | 'signed' | 'preview'
  ttlSeconds?: number
  forceDownload?: boolean
}
export interface GonjaClient {
  readonly options: ClientOptions
  /** The locale that explorers and pickers without an explicit `locale` option follow. */
  readonly locale: Locale
  /** Switches `client.locale` and every mounted surface that follows it, without remounting. */
  setLocale(locale: Locale): void
  /** Calls `listener` after each locale change. Returns a function that unsubscribes. */
  onLocaleChange(listener: (locale: Locale) => void): () => void
  request<K extends Action>(action: K, input: Input<K>, signal?: AbortSignal): Promise<Output<K>>
  upload(
    file: File,
    onProgress?: (percent: number) => void,
    options?: UploadOptions,
  ): Promise<SelectedAsset>
  openPicker(options?: PickerOptions): Promise<SelectedAsset[] | null>
  resolveUrl(target: Target, options?: ResolveOptions): Promise<string>
}
