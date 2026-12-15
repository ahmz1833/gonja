# Embed Gonja

Use Node 24 for the service and a modern browser with ES modules for the UI. Build the packages in dependency order with `pnpm build:packages`. With a pnpm workspace, reference `@gonja/server` and `@gonja/ui` with `workspace:*`. To test an external installation before publishing, pack all four packages with `pnpm --filter './packages/*' pack --pack-destination "$PWD/dist"` and install the tarballs together. The packages are ESM with TypeScript declarations.

## Host route

Mount one handler at a catch-all route. In Next.js App Router the file can be `app/api/gonja/[...action]/route.ts`. Create the store and handler once per process. Supply your existing session and profile loaders in the two host imports below. Keep this code in server modules.

```ts
import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions, type Actor } from '@gonja/core/contracts'
import { profiles, appOrigin } from '@/server/config'
import { getUserFromSession, getUserById } from '@/server/auth'

export const runtime = 'nodejs'

function actorFor(user: { id: string; role: string } | null): Actor | null {
  if (!user) return null
  if (user.role === 'admin') return { id: user.id, permissions }
  if (user.role !== 'editor') return null
  return {
    id: user.id,
    permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate'],
    allowedBuckets: [{ profileId: 'origin', bucket: 'images' }],
    allowedPrefixes: ['editorial/'],
  }
}

const ready = createPostgresStore(process.env.DATABASE_URL!).then(store =>
  createHandler({
    profiles,
    store,
    publicShareBaseUrl: appOrigin + '/api/gonja',
    resolveActor: async req => actorFor(await getUserFromSession(req)),
    resolveShareCreator: async id => actorFor(await getUserById(id)),
    maxPresignTtlSeconds: 3600,
  })
)

export async function POST(request: Request) {
  if (request.headers.get('origin') !== appOrigin) return new Response(null, { status: 403 })
  return (await ready)(request)
}

export async function GET(request: Request) {
  return (await ready)(request)
}
```

For a Payload admin, resolve its authenticated user from the incoming request and map the user's roles in the same way. Do not trust a role from a request header or a form. The client sends same-origin cookies and accepts a static or async `headers` option for host CSRF tokens. The handler requires JSON. Reuse the host's CSRF checks and rate limiting. A custom `guard(context)` can narrow each authorized operation, including the anonymous `accessShare` action. Return an explicit boolean.

A permission grants the corresponding operation within both the bucket and prefix allowlists. An absent allowlist is unrestricted. An empty allowlist grants no resources. Prefixes end in a slash and apply to both ends of moves. Prefix-scoped actors cannot manage bucket policy or perform global upload cleanup. Actor scopes are evaluated on every authenticated request. Use `resolveShareCreator` to reevaluate existing shares against the creator's current permissions. The optional public share base URL must point at the handler root and must be trusted configuration.

## Browser and picker

```ts
import { createClient, type SelectedAsset } from '@gonja/ui'

const client = createClient({
  baseUrl: '/api/gonja',
  location: { profileId: 'origin', bucket: 'images' },
  prefix: 'editorial/',
  locale: 'fa',
  multipartThreshold: 16 * 1024 ** 2,
  partSize: 8 * 1024 ** 2,
  concurrency: 3,
})

export async function choose(): Promise<SelectedAsset[] | null> {
  return client.openPicker({ accept: 'image/*,.pdf', multiple: true })
}

export async function getDownload(asset: SelectedAsset) {
  return client.resolveUrl(asset, { mode: 'signed', ttlSeconds: 600, forceDownload: true })
}
```

The picker returns `null` on cancellation. Use a stable client per identity. Dispose of the explorer on unmount or identity changes. Use `@gonja/ui/client` for an imperative-only entry point that imports the picker on demand. Upload reports integer progress from 0 to 100. Pass an AbortSignal in the third argument to cancel. For a custom key use the full key, including its prefix. A new upload defaults to the selected profile, bucket and prefix or the first permitted location returned by the session endpoint.

The default `resolveUrl` mode is a short private preview. The `signed` mode accepts a custom TTL, and `public` returns the configured CDN address. To issue a tracked share use the typed API directly. Pass only the location and key to target operations.

```ts
const target = { profileId: 'origin', bucket: 'images', key: 'editorial/cover.png' }
const share = await client.request('createShare', {
  ...target, ttlSeconds: 86400, maxDownloads: 3, forceDownload: true,
})
await client.request('revokeShare', { token: share.token })
```

The typed operation map lives in [contracts.ts](../packages/core/src/contracts.ts). Each operation takes a JSON body at `POST {basePath}/{action}` and returns the output directly, or `null` for a void action. A non-success response contains `{ error: { code, message } }`. Only `GET {basePath}/s/{token}` is anonymous. Handlers default to `/api/gonja`.

## Storage integrations

Use `createSqliteStore(path)` from `@gonja/server/sqlite` or `createPostgresStore(connectionString)` from `@gonja/server/postgres`. Both return promises. The in-memory `createMemoryStore()` is synchronous. A host implementing `StateStore` must atomically check expiry, revocation and quotas inside `consumeShare`. Use UTC ISO timestamps. Audit events include an ID, actor, timestamp, action, target, outcome and allowlisted details. An audit failure produces an error even when the provider has committed a change. Check the target before retrying.

Audit and share pages accept an optional `before` cursor. Use the last returned event's `{ at, id }` for the next audit page. For shares use `{ at: last.createdAt, id: last.token }` and protect the cursor like the share URL. Both lists sort by timestamp and then ID, descending. A custom state store should use both values for its exclusive upper bound. This avoids duplicates when new actions are recorded while the operator reads older pages.

Object headers and tags remain in S3. To maintain a secondary host index, wrap the storage service and pass the result in the handler's `storage` option.

```ts
import { createStorage } from '@gonja/core'
import { withMetadataStore } from '@gonja/server'

const storage = withMetadataStore(
  createStorage(profiles),
  { apply: changes => index.applyBatch(changes) },
  (error, changes) => retryQueue.enqueue(changes, error),
)
```

Use idempotent updates. Stat and upload confirmation can repeat an upsert. A folder move reports only successful key pairs from that page. A failed callback cannot roll back a completed S3 operation. Reconcile out-of-band changes through the provider's own events or an inventory scan.

## Styling

Give the explorer a container with a definite height, for example `height: min(80dvh, 800px)`. Components use Shadow DOM and container queries. Put your semantic CSS tokens on the host element and use `themeRoot` on the client or picker when the modal should inherit those variables.

```css
.asset-field {
  --gonja-bg: var(--theme-bg);
  --gonja-surface: var(--theme-elevation-50);
  --gonja-border: var(--theme-elevation-150);
  --gonja-fg: var(--theme-text);
  --gonja-accent: #5146df;
  --gonja-radius: 8px;
  --gonja-font-sans: Inter, Vazirmatn, sans-serif;
}
```

For the Payload token mapping, import `@gonja/ui/payload.css` and use the `gonja-payload` class on your themed container. The stylesheet also recognizes Payload's `html[data-theme]`.

## React

The standalone app mounts the React wrapper. Use a client component in a server-rendered host.

```tsx
'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@gonja/ui/client'
import { GonjaExplorer, GonjaPickerModal, type Asset } from '@gonja/react'

export function MediaField({ onChange }: { onChange: (asset: Asset) => void }) {
  const client = useMemo(() => createClient({ baseUrl: '/api/gonja' }), [])
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Choose cover</button>
      <GonjaPickerModal
        client={client}
        open={open}
        accept="image/*"
        onClose={selection => {
          setOpen(false)
          if (selection?.[0]) onChange(selection[0])
        }}
      />
      <GonjaExplorer client={client} height={640} />
    </>
  )
}
```

For imperative React usage, `useGonjaPicker(client)` returns a stable function accepting the same picker options. A programmatic caller can pass a signal to dismiss an open picker when its host unmounts.
