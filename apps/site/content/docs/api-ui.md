---
title: '@gonja/ui'
nav: '@gonja/ui'
description: API reference for @gonja/ui, @gonja/ui/client, and @gonja/ui/payload.css — client, explorer handle, modal picker, and theme tokens.
---

# `@gonja/ui`

`@gonja/ui` provides the Shadow DOM explorer, modal picker, imperative browser client, and Payload CMS theme bridge. Importing `@gonja/ui` or `@gonja/ui/client` never touches `window`, `document`, or `HTMLElement`, making both SSR-safe.

## Entry points

| Import path             | Exports                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `@gonja/ui`             | `createClient`, `mountExplorer`, `openPicker`, `THEME_TOKENS`, `explorerStyles`, and all browser contracts.                      |
| `@gonja/ui/client`      | Lightweight imperative client (`createClient` and contracts) that lazy-imports the picker UI only when `openPicker()` is called. |
| `@gonja/ui/payload.css` | CSS stylesheet mapping Payload CMS v3 theme variables onto `--gonja-*` tokens (`sideEffects: ["**/*.css"]`).                     |

## `createClient(options)`

```ts
export type Locale = 'en' | 'fa'

export type SelectedAsset = Asset & { mimeType: string }

export interface ClientOptions {
  baseUrl: string
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
  location?: Location
  prefix?: string
  locale?: Locale
  multipartThreshold?: number // default 16 MiB (max 5 GiB)
  partSize?: number // default 8 MiB (5 MiB – 5 GiB)
  concurrency?: number // default 3 (1 – 12)
  themeRoot?: HTMLElement
}

export interface GonjaClient {
  readonly options: ClientOptions
  readonly locale: Locale
  setLocale(locale: Locale): void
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

export function createClient(options: ClientOptions): GonjaClient
```

### Key behaviors

- `locale` / `setLocale(locale)` / `onLocaleChange(listener)`: switches locale live across all unpinned mounted explorers and open pickers without remounting or losing folder/selection/scroll state.
- `upload(file, onProgress?, options?)`: uses single presigned `PUT` below `multipartThreshold` and parallel multipart upload at or above it. Returns `SelectedAsset` (`mimeType` defaults to `'application/octet-stream'`, `size` is always present, `publicUrl` is set when the bucket has `publicBaseUrl`).
- `resolveUrl(target, options?)`: resolves a `'preview'` (default, short-lived signed GET), `'signed'` (custom `ttlSeconds` and `forceDownload`), or `'public'` (configured `publicBaseUrl`) URL.
- `request(action, input, signal?)`: sends `POST ${baseUrl}/${action}` with `credentials: 'same-origin'`, `redirect: 'error'`, and throws `GonjaError` on non-2xx responses.

## `mountExplorer(root, client, options?)`

```ts
export interface ExplorerOptions {
  locale?: Locale
  location?: Location
  prefix?: string
  onSelect?: (asset: SelectedAsset) => void
}

export type ExplorerHandle = (() => void) & {
  update(options: Partial<Pick<ExplorerOptions, 'locale' | 'onSelect'>>): void
}

export function mountExplorer(
  root: HTMLElement,
  client: GonjaClient,
  options?: ExplorerOptions,
): ExplorerHandle
```

Mounts the explorer inside an open Shadow Root attached to `root`. Calling the returned `ExplorerHandle` unmounts the explorer and cleans up listeners. Calling `handle.update({ locale, onSelect })` updates options in place without tearing down the explorer.

When `options.locale` is omitted, the explorer follows `client.locale` automatically. When `options.locale` is supplied, that surface is pinned until updated via `handle.update`.

## `openPicker(client, options?)`

```ts
export interface PickerOptions extends ExplorerOptions {
  signal?: AbortSignal
  accept?: string // comma-separated MIME types, wildcards, or extensions (e.g. 'image/*,.pdf')
  multiple?: boolean // default false
  title?: string
  themeRoot?: HTMLElement
}

export function openPicker(client: GonjaClient, options?: PickerOptions): Promise<SelectedAsset[] | null>
```

Opens a Shadow DOM modal dialog and resolves to `SelectedAsset[]` on confirmation or `null` on cancellation, Escape, backdrop click, or `signal` abort.

## Upload & resolve option types

```ts
export interface UploadOptions extends Partial<Target> {
  signal?: AbortSignal
  overwrite?: boolean
}

export interface ResolveOptions {
  mode?: 'public' | 'signed' | 'preview'
  ttlSeconds?: number
  forceDownload?: boolean
}
```

## Theme exports

- `THEME_TOKENS`: readonly tuple of all 31 supported `--gonja-*` custom property names.
- `explorerStyles`: compiled Shadow DOM stylesheet string.
