---
title: '@gonja/react'
nav: '@gonja/react'
description: API reference for @gonja/react — GonjaExplorer, GonjaPickerModal, useGonjaPicker, and openGonjaPicker.
---

# `@gonja/react`

`@gonja/react` wraps `@gonja/ui` in SSR-safe React 18+ components and hooks. Its compiled entry point preserves the `'use client'` directive and lazy-imports `@gonja/ui` inside browser effects so server rendering never accesses DOM globals.

## Re-exported types

`@gonja/react` re-exports these types from `@gonja/ui` for convenience:

`Asset`, `SelectedAsset`, `ClientOptions`, `ExplorerOptions`, `ExplorerHandle`, `GonjaClient`, `Locale`, `Location`, `PickerOptions`, `Target`.

## `<GonjaExplorer>`

```tsx
export interface GonjaExplorerProps extends ExplorerOptions {
  client: GonjaClient
  className?: string
  style?: CSSProperties
  height?: number | string // defaults to 640 when neither height nor style.height is set
}

export function GonjaExplorer(props: GonjaExplorerProps): JSX.Element
```

Renders a `<div data-gonja-root="">` placeholder during SSR and mounts the Shadow DOM explorer after hydration.

- Changing `locale` or `onSelect` updates the mounted surface in place via `handle.update(...)` with no teardown — folder, selection, and scroll position stay intact.
- Changing `client`, `location` (compared by `profileId` + `bucket`), or `prefix` remounts for the new scope.
- Cleans up automatically on unmount.

## `<GonjaPickerModal>`

```tsx
export interface GonjaPickerModalProps extends Omit<PickerOptions, 'signal'> {
  client: GonjaClient
  open: boolean
  onClose: (selection: SelectedAsset[] | null) => void
}

export function GonjaPickerModal(props: GonjaPickerModalProps): null
```

Declarative modal wrapper around `client.openPicker`:

- Opens when `open` transitions to `true` and dismisses cleanly when `open` becomes `false` or the component unmounts.
- Calls `onClose(selection)` with `SelectedAsset[]` on confirm or `null` on cancel.
- Follows live `locale` prop changes while the modal is open.

## `useGonjaPicker(client)`

```tsx
export function useGonjaPicker(
  client: GonjaClient,
): (options?: PickerOptions) => Promise<SelectedAsset[] | null>
```

Returns a memoized function bound to `client` that opens the modal picker on demand. Safe to pass to event handlers or memoized child components.

## `openGonjaPicker(client, options?)`

```tsx
export async function openGonjaPicker(
  client: GonjaClient,
  options?: PickerOptions,
): Promise<SelectedAsset[] | null>
```

Imperative helper that returns `null` immediately if called on the server (`typeof window === 'undefined'`), otherwise lazy-loads `@gonja/ui` and invokes `openPicker(client, options)`.
