---
title: React
nav: React
description: Embed Gonja in React 18 or 19 with SSR-safe <GonjaExplorer>, <GonjaPickerModal>, and useGonjaPicker.
---

# React

`@gonja/react` provides declarative and hook-based bindings around `@gonja/ui`. The package preserves `'use client'` in its compiled output and lazily imports the browser UI bundle so server-side rendering never touches `window`, `document`, or `HTMLElement`.

## Install

```bash
pnpm add @gonja/react @gonja/ui
```

`@gonja/react` requires `react >=18` and `react-dom >=18`.

## Create a stable client

Keep one `GonjaClient` instance per user identity via `useMemo` or a React context. Import `createClient` from `@gonja/ui/client` so the full explorer bundle is only loaded when needed.

```tsx title="lib/gonja-client.ts"
'use client'
import { createClient } from '@gonja/ui/client'

export const gonjaClient = createClient({
  baseUrl: '/api/gonja',
  locale: 'en',
  multipartThreshold: 16 * 1024 ** 2,
  partSize: 8 * 1024 ** 2,
  concurrency: 3,
})
```

## Full explorer (`<GonjaExplorer>`)

`<GonjaExplorer>` renders an empty container during SSR and mounts the Shadow DOM explorer after hydration. Give it an explicit `height` (defaults to `640` px if neither `height` nor `style.height` is set).

```tsx title="components/AssetLibrary.tsx"
'use client'
import { GonjaExplorer, type Locale, type SelectedAsset } from '@gonja/react'
import { gonjaClient } from '@/lib/gonja-client'

export function AssetLibrary({
  locale,
  onPick,
}: {
  locale: Locale
  onPick?: (asset: SelectedAsset) => void
}) {
  return (
    <GonjaExplorer
      client={gonjaClient}
      locale={locale}
      location={{ profileId: 'origin', bucket: 'images' }}
      prefix="editorial/"
      height="min(80dvh, 760px)"
      onSelect={onPick}
    />
  )
}
```

Changing the `locale` or `onSelect` prop calls `handle.update(...)` in place with no teardown — the active folder, selection, and scroll position stay intact. Changing `client`, `location`, or `prefix` remounts the explorer cleanly for the new target.

## Declarative modal picker (`<GonjaPickerModal>`)

```tsx title="components/CoverImageField.tsx"
'use client'
import { useState } from 'react'
import { GonjaPickerModal, type SelectedAsset } from '@gonja/react'
import { gonjaClient } from '@/lib/gonja-client'

export function CoverImageField({ onChange }: { onChange: (asset: SelectedAsset) => void }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Choose cover image
      </button>
      <GonjaPickerModal
        client={gonjaClient}
        open={open}
        accept="image/*"
        title="Select cover image"
        onClose={(selection) => {
          setOpen(false)
          if (selection?.[0]) onChange(selection[0])
        }}
      />
    </>
  )
}
```

An open `<GonjaPickerModal>` follows `locale` prop changes live and automatically aborts if the host component unmounts.

## Imperative hook (`useGonjaPicker`)

For toolbar buttons, command palettes, or custom form controls, `useGonjaPicker(client)` returns a memoized function that resolves to `SelectedAsset[] | null` (`null` on cancel or on the server):

```tsx title="components/GalleryButton.tsx"
'use client'
import { useGonjaPicker } from '@gonja/react'
import { gonjaClient } from '@/lib/gonja-client'

export function GalleryButton({ onAdd }: { onAdd: (urls: string[]) => void }) {
  const pick = useGonjaPicker(gonjaClient)

  async function handleClick() {
    const selected = await pick({ accept: 'image/*,video/*', multiple: true })
    if (!selected) return
    const urls = await Promise.all(
      selected.map((asset) =>
        gonjaClient.resolveUrl(asset, { mode: asset.publicUrl ? 'public' : 'signed', ttlSeconds: 3600 }),
      ),
    )
    onAdd(urls)
  }

  return (
    <button type="button" onClick={() => void handleClick()}>
      Insert media
    </button>
  )
}
```

## Theme inheritance in React

Because `<GonjaPickerModal>` appends its dialog host to `document.body`, pass `themeRoot` on `createClient` or on the picker when your `--gonja-*` variables are defined on a scoped container instead of `:root` / `html`:

```tsx
const client = useMemo(
  () => createClient({ baseUrl: '/api/gonja', themeRoot: containerRef.current ?? undefined }),
  [],
)
```
