---
title: Plain JavaScript
nav: Plain JavaScript
description: Mount Gonja in vanilla TypeScript or JavaScript apps, Astro, Vue, Svelte, or server-rendered admin panels.
---

# Plain JavaScript

`@gonja/ui` has zero framework peer dependencies. Its explorer and modal picker run inside Shadow DOM and expose plain functions (`createClient`, `mountExplorer`, `openPicker`) that work in vanilla JavaScript, Vue, Svelte, Astro, Rails, Django, or Laravel admins.

## Install

```bash
pnpm add @gonja/ui
```

Use `@gonja/ui` when you mount the explorer upfront, or `@gonja/ui/client` when you want a lightweight imperative client that lazy-loads the picker UI only when `client.openPicker()` is called.

## Mount the explorer

Give the host element a definite height (`height: min(80dvh, 760px)` or a flex child with `min-height: 0`). `mountExplorer` returns an `ExplorerHandle` — a dispose function with an `.update()` method for live updates.

```html title="index.html"
<div id="gonja-root" style="height: min(80dvh, 760px)"></div>
<script type="module" src="/src/assets.ts"></script>
```

```ts title="src/assets.ts"
import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({
  baseUrl: '/api/gonja',
  location: { profileId: 'origin', bucket: 'images' },
  prefix: 'editorial/',
  locale: 'en',
})

const host = document.getElementById('gonja-root')!
const handle = mountExplorer(host, client, {
  onSelect(asset) {
    console.log('Selected:', asset.key, asset.mimeType, asset.size)
  },
})

// Update locale live without tearing down folder state or scroll position
document.getElementById('lang-fa')?.addEventListener('click', () => {
  client.setLocale('fa')
})

// Or pin/update a single surface directly
handle.update({ locale: 'en' })

// Tear down on route leave or identity change
window.addEventListener('pagehide', () => handle())
```

## Open the modal picker

`client.openPicker(options)` mounts a Shadow DOM modal dialog, traps focus, handles Escape, and resolves to `SelectedAsset[] | null`:

```ts title="src/picker.ts"
import { createClient } from '@gonja/ui/client'

const client = createClient({
  baseUrl: '/api/gonja',
  headers: () => ({
    'x-csrf-token': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '',
  }),
})

const controller = new AbortController()

const picked = await client.openPicker({
  accept: 'image/*,.pdf',
  multiple: true,
  title: 'Attach files',
  signal: controller.signal,
})

if (picked) {
  for (const asset of picked) {
    const url = await client.resolveUrl(asset, { mode: 'signed', ttlSeconds: 900, forceDownload: true })
    console.log(asset.key, asset.mimeType, asset.size, url)
  }
}
```

## Upload files directly

```ts title="src/upload.ts"
const input = document.querySelector<HTMLInputElement>('#file-input')!
const progressEl = document.querySelector<HTMLProgressElement>('#upload-progress')!

input.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return
  const abort = new AbortController()
  const asset = await client.upload(
    file,
    (percent) => {
      progressEl.value = percent
    },
    {
      profileId: 'origin',
      bucket: 'images',
      key: `editorial/${file.name}`,
      overwrite: false,
      signal: abort.signal,
    },
  )
  console.log('Uploaded:', asset.key, asset.etag, asset.mimeType)
})
```

## Styling in non-React apps

Define `--gonja-*` tokens on `:root` or on the container element. If you style a scoped container rather than `:root`, pass `themeRoot: containerElement` to `createClient` so modal pickers inherit the same theme variables. See [Theming](/docs/theming/).
