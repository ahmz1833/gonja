import type { Action, Asset, Input, Location, Output, Target } from '@gonja/core/contracts'
export type { Asset as SelectedAsset, Asset, Target, Location } from '@gonja/core/contracts'
export type Locale = 'en' | 'fa'
export interface ClientOptions {
  baseUrl: string
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
  location?: Location
  prefix?: string
  locale?: Locale
  multipartThreshold?: number
  partSize?: number
  concurrency?: number
  themeRoot?: HTMLElement
}
export interface ExplorerOptions {
  locale?: Locale
  location?: Location
  prefix?: string
  onSelect?: (asset: Asset) => void
}
export interface PickerOptions extends ExplorerOptions {
  signal?: AbortSignal
  accept?: string
  multiple?: boolean
  title?: string
  themeRoot?: HTMLElement
}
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
  request<K extends Action>(action: K, input: Input<K>, signal?: AbortSignal): Promise<Output<K>>
  upload(file: File, onProgress?: (percent: number) => void, options?: UploadOptions): Promise<Asset>
  openPicker(options?: PickerOptions): Promise<Asset[] | null>
  resolveUrl(target: Target, options?: ResolveOptions): Promise<string>
}
