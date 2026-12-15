---
title: Imperative client
nav: Imperative client
description: Bridge Gonja's imperative client to rich-text editors, block editors, and CMS media fields without tight coupling.
---

# Imperative client

Gonja is editor-agnostic by design. Instead of shipping editor-specific plugins that lock you into one rich-text stack, `@gonja/ui/client` exposes a small imperative client (`upload`, `openPicker`, `resolveUrl`, `request`) that adapts to any editor asset adapter or CMS media field in a few lines.

## Durable references vs URLs

Store `{ profileId, bucket, key }` (plus optional metadata like `mimeType` and `size`) as your durable reference in your database or document schema — never store a presigned URL.

- **Public buckets** (`publicBaseUrl` configured): `asset.publicUrl` is stable and ready for `<img src>` or CDN delivery.
- **Private buckets**: resolve a fresh URL on demand via `client.resolveUrl(target, { mode: 'signed', ttlSeconds })` or issue a tracked share via `client.request('createShare', ...)`.

## Bridging to a generic editor `AssetAdapter`

Most rich-text and block editors (ProseMirror, TipTap, Lexical, Raasta, Editor.js, Slate) expect an adapter that handles file drops/pastes and a "browse media" action, returning a normalized `{ url, key, mimeType, sizeBytes }` object.

```ts title="lib/editor-asset-adapter.ts"
import { createClient, type SelectedAsset } from '@gonja/ui/client'

export interface EditorAsset {
  url: string
  key: string
  mimeType: string
  sizeBytes: number
}

export interface AssetAdapter {
  upload(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<EditorAsset>
  pick(options?: { accept?: string; multiple?: boolean }): Promise<EditorAsset[] | null>
  resolveUrl(key: string): Promise<string>
}

export function createGonjaEditorAdapter(options: {
  baseUrl: string
  profileId: string
  bucket: string
  prefix?: string
  locale?: 'en' | 'fa'
}): AssetAdapter {
  const location = { profileId: options.profileId, bucket: options.bucket }
  const client = createClient({
    baseUrl: options.baseUrl,
    location,
    prefix: options.prefix,
    locale: options.locale,
  })

  async function toEditorAsset(asset: SelectedAsset): Promise<EditorAsset> {
    const url = asset.publicUrl ?? (await client.resolveUrl(asset, { mode: 'preview' }))
    return {
      url,
      key: asset.key,
      mimeType: asset.mimeType,
      sizeBytes: asset.size,
    }
  }

  return {
    async upload(file, onProgress, signal) {
      const uploaded = await client.upload(file, onProgress, { signal })
      return toEditorAsset(uploaded)
    },
    async pick(pickerOptions) {
      const selected = await client.openPicker({
        accept: pickerOptions?.accept ?? 'image/*',
        multiple: pickerOptions?.multiple ?? false,
      })
      if (!selected) return null
      return Promise.all(selected.map(toEditorAsset))
    },
    async resolveUrl(key) {
      return client.resolveUrl({ ...location, key }, { mode: 'signed', ttlSeconds: 900 })
    },
  }
}
```

> [!NOTE]
> `SelectedAsset` guarantees `mimeType: string` (falling back to `'application/octet-stream'` when S3 omits `contentType`), `size: number`, and `publicUrl?: string` when the bucket has `publicBaseUrl`.

## Bridging to CMS media fields

For custom media fields in Payload CMS, Strapi, or a bespoke admin form, store the full `Target` alongside display metadata so the field can render previews and re-sign URLs later:

```ts title="types/media-ref.ts"
import type { SelectedAsset } from '@gonja/ui/client'

export interface StoredMediaRef {
  profileId: string
  bucket: string
  key: string
  mimeType: string
  sizeBytes: number
  publicUrl?: string
}

export function fromSelectedAsset(asset: SelectedAsset): StoredMediaRef {
  return {
    profileId: asset.profileId,
    bucket: asset.bucket,
    key: asset.key,
    mimeType: asset.mimeType,
    sizeBytes: asset.size,
    publicUrl: asset.publicUrl,
  }
}
```

## Calling typed server actions directly

Every action in `Api` is available through `client.request(action, input, signal?)` with full TypeScript inference for both inputs and outputs:

```ts title="lib/shares.ts"
const target = { profileId: 'origin', bucket: 'images', key: 'editorial/press-kit.zip' }

// Create a revocable share link valid for 24 hours, max 5 downloads
const share = await client.request('createShare', {
  ...target,
  ttlSeconds: 86_400,
  maxDownloads: 5,
  forceDownload: true,
})
console.log('Share URL:', share.url)

// List shares for that exact file
const existing = await client.request('shares', {
  profileId: target.profileId,
  bucket: target.bucket,
  prefix: target.key,
  limit: 20,
})

// Revoke immediately
await client.request('revokeShare', { token: share.token })
```

## Upload options and cancellation

- Files below `multipartThreshold` (default 16 MiB) use a single presigned `PUT` followed by `confirmUpload`.
- Larger files automatically switch to parallel multipart uploads (`partSize` default 8 MiB, `concurrency` default 3).
- `onProgress` receives monotonically increasing integers from `0` to `100`.
- Passing an `AbortSignal` aborts in-flight XHRs and calls `abortMultipart` (with a 15-second timeout) to avoid orphaned parts.
- When `key` is omitted, Gonja defaults to `(options.prefix ?? '') + file.name` inside the configured `location` (or the first permitted bucket returned by `session`). Pass a full key including its prefix to override the destination.
