# Embed Gonja

Use Node.js `>=22.13.0` for the published libraries (Node 24 for the standalone app and workbench) and a modern browser with ES modules for the UI. Build the packages in dependency order with `pnpm build:packages`. With a pnpm workspace, reference `@gonja/server` and `@gonja/ui` with `workspace:*`. To test an external installation before publishing, pack all four packages with `pnpm --filter './packages/*' pack --pack-destination "$PWD/dist"` and install the tarballs together. All packages are ESM with TypeScript declarations.

## Host routes (Next.js App Router)

Create the store and handler once per process in a server-only module, then mount one catch-all API route at `app/api/gonja/[...action]/route.ts` and a clean share route at `app/s/[token]/route.ts`. Always export `runtime = 'nodejs'`.

```ts
// lib/gonja.ts
import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions, type Actor, type Profile } from '@gonja/core/contracts'
import { getUserFromSession, getUserById } from '@/server/auth'

const profiles: Profile[] = [
  {
    id: 'origin',
    label: 'Media',
    region: 'us-east-1',
    endpoint: process.env.S3_INTERNAL_ENDPOINT,
    presignEndpoint: process.env.S3_PUBLIC_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
    buckets: [{ name: 'images', publicBaseUrl: process.env.CDN_IMAGES_URL }, { name: 'vault' }],
  },
]

function actorFor(user: { id: string; role: string } | null): Actor | null {
  if (!user) return null
  if (user.role === 'admin') return { id: user.id, permissions }
  if (user.role !== 'editor') return null
  return {
    id: user.id,
    permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate', 'link:share'],
    allowedBuckets: [{ profileId: 'origin', bucket: 'images' }],
    allowedPrefixes: ['editorial/'],
  }
}

export const gonjaReady = createPostgresStore(process.env.DATABASE_URL!, {
  schema: 'gonja',
}).then((store) =>
  createHandler({
    profiles,
    store,
    basePath: '/api/gonja',
    shareBaseUrl: process.env.APP_ORIGIN + '/s',
    resolveActor: async (req) => actorFor(await getUserFromSession(req)),
    resolveShareCreator: async (id) => actorFor(await getUserById(id)),
    maxPresignTtlSeconds: 3600,
  }),
)
```

```ts
// app/api/gonja/[...action]/route.ts
import { gonjaReady } from '@/lib/gonja'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (request.headers.get('origin') !== process.env.APP_ORIGIN) {
    return new Response(null, { status: 403 })
  }
  return (await gonjaReady)(request)
}

export async function GET(request: Request) {
  return (await gonjaReady)(request)
}
```

```ts
// app/s/[token]/route.ts
import { createShareHandler } from '@gonja/server'
import { gonjaReady } from '@/lib/gonja'

export const runtime = 'nodejs'

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const share = createShareHandler(await gonjaReady)
  return share(request, context)
}
```

`createHandler` accepts Next.js `NextRequest` and ignores the route-handler second `context` argument; with top-level `await` you can export `export { gonja as GET, gonja as POST }` directly. `createShareHandler` accepts either a `GonjaHandler` or `ServerConfig`, reads `context.params.token` (synchronous or `Promise`) or falls back to the last path segment, and rejects non-`GET` methods with `405`. `createHandler` continues serving `GET {basePath}/s/{token}` alongside `/s/{token}` for compatibility.

`shareBaseUrl` accepts an absolute HTTP(S) URL (for example `'https://example.org/s'`) or a root-relative path (`'/s'`), defaults to `${basePath}/s`, and must come from trusted server configuration. When your server reaches S3 over an internal Docker or Kubernetes address (`endpoint: 'http://minio:9000'`), set `presignEndpoint` to the browser-reachable HTTPS URL (`'https://s3.example.org'`) so local SigV4 presigning signs the public host without rewriting URLs after signing.

For a Payload CMS v3 host, mount a Custom Admin View at `/admin/assets`, resolve the authenticated user via `payload.auth({ headers: request.headers })`, import `@gonja/ui/payload.css`, and sync Payload's active language into Gonja with `client.setLocale(locale)`. Never trust a role from a request header or form field. The browser client sends same-origin cookies and accepts a static or async `headers` option for host CSRF tokens. A custom `guard(context)` can narrow each authorized operation, including anonymous `accessShare`; return an explicit `true` to permit.

A permission grants the corresponding operation within both the bucket and prefix allowlists. An absent allowlist is unrestricted; an empty allowlist grants no resources. Prefixes end in a slash and apply to both ends of moves. Prefix-scoped actors cannot manage bucket policy or perform global upload cleanup. Actor scopes are evaluated on every authenticated request. Use `resolveShareCreator` to reevaluate existing shares against the creator's current permissions.

## Browser, picker, and editor adapters

```ts
import { createClient, mountExplorer, type SelectedAsset } from '@gonja/ui'

const client = createClient({
  baseUrl: '/api/gonja',
  location: { profileId: 'origin', bucket: 'images' },
  prefix: 'editorial/',
  locale: 'fa',
  multipartThreshold: 16 * 1024 ** 2,
  partSize: 8 * 1024 ** 2,
  concurrency: 3,
})

const handle = mountExplorer(document.querySelector('#assets')!, client)

// Switch locale live across mounted explorers and open pickers without remounting
client.setLocale('en')
// Or update a pinned surface directly
handle.update({ locale: 'fa' })

export async function choose(): Promise<SelectedAsset[] | null> {
  return client.openPicker({ accept: 'image/*,.pdf', multiple: true })
}

export async function getDownload(asset: SelectedAsset) {
  return client.resolveUrl(asset, { mode: 'signed', ttlSeconds: 600, forceDownload: true })
}
```

`SelectedAsset` extends `Asset` with a guaranteed `mimeType: string` (`contentType ?? 'application/octet-stream'`); `size` is always present and `publicUrl` is set when the bucket configures `publicBaseUrl`. To bridge Gonja to a rich-text editor `AssetAdapter` or CMS media field, map each `SelectedAsset` to `{ url, key, mimeType, sizeBytes }` using `asset.publicUrl ?? await client.resolveUrl(asset)` and persist `{ profileId, bucket, key }` as the durable reference.

The picker returns `null` on cancellation. Use a stable client per identity and dispose of the explorer handle on unmount or identity changes. Use `@gonja/ui/client` for an imperative-only entry point that imports the picker on demand. Neither `@gonja/ui` nor `@gonja/react` touches `window`, `document`, or `HTMLElement` on import.

`client.locale`, `client.setLocale(locale)`, and `client.onLocaleChange(listener)` switch direction, `lang`, and localized strings in place without tearing down the explorer or losing folder, selection, and scroll state. Passing an explicit `locale` option pins a surface; omitting it follows `client.locale`.

Upload reports integer progress from 0 to 100. Pass an `AbortSignal` in the third argument to cancel. For a custom key use the full key, including its prefix. A new upload defaults to the selected profile, bucket, and prefix or the first permitted location returned by `session`.

The default `resolveUrl` mode is a short private preview. The `signed` mode accepts a custom TTL, and `public` returns the configured CDN address. To issue a tracked share use `client.request`:

```ts
const target = { profileId: 'origin', bucket: 'images', key: 'editorial/cover.png' }
const share = await client.request('createShare', {
  ...target,
  ttlSeconds: 86_400,
  maxDownloads: 3,
  forceDownload: true,
})
await client.request('revokeShare', { token: share.token })
```

The typed operation map lives in [contracts.ts](../packages/core/src/contracts.ts). Each operation takes a JSON body at `POST {basePath}/{action}` and returns the output directly, or `null` for a void action. A non-success response contains `{ error: { code, message } }`. Only share redemption (`GET {shareBaseUrl}/{token}` and `GET {basePath}/s/{token}`) is anonymous. Handlers default to `/api/gonja`.

## Storage integrations

Use `createSqliteStore(path, options?)` from `@gonja/server/sqlite` or `createPostgresStore(connection, options?)` from `@gonja/server/postgres`. Both return `Promise<GonjaStateStore>` (`StateStore & { close(): Promise<void> }`). The in-memory `createMemoryStore()` is synchronous.

- **PostgreSQL connection**: pass a connection string, a `pg.PoolConfig`, or an existing `pg.Pool` (`PgPoolLike` with `{ query, connect }`). `store.close()` ends the pool only when Gonja created it; a passed pool is never ended.
- **Schema and prefix isolation**: pass `{ schema: 'gonja', tablePrefix: 'gonja_' }` to `createPostgresStore` (or `{ tablePrefix }` to `createSqliteStore`). Identifiers are validated with `^[a-z_][a-z0-9_]{0,40}$` and double-quoted. Migrations run in a transaction guarded by `pg_advisory_xact_lock` so concurrent replicas cannot race.
- **Drizzle / Payload CMS**: when sharing one PostgreSQL database with Drizzle ORM or Payload CMS, isolate Gonja in `schema: 'gonja'` and set `schemaFilter: ['public']` on Drizzle / `postgresAdapter` so schema push and migrations ignore Gonja's tables.

A host implementing a custom `StateStore` must atomically check expiry, revocation, and quotas inside `consumeShare`. Use UTC ISO timestamps. Audit events include an ID, actor, timestamp, action, target, outcome, and allowlisted details. An audit failure produces an error even when the provider has committed a change; check the target before retrying.

Audit and share pages accept an optional `before` cursor. Use the last returned event's `{ at, id }` for the next audit page. For shares use `{ at: last.createdAt, id: last.token }` and protect the cursor like the share URL. Both lists sort by timestamp and then ID, descending.

Object headers and tags remain in S3. To maintain a secondary host index, wrap the storage service and pass the result in the handler's `storage` option.

```ts
import { createStorage } from '@gonja/core'
import { withMetadataStore } from '@gonja/server'

const storage = withMetadataStore(
  createStorage(profiles),
  { apply: (changes) => index.applyBatch(changes) },
  (error, changes) => retryQueue.enqueue(changes, error),
)
```

Use idempotent updates. Stat, edit, and upload confirmation can repeat an upsert. A folder move reports only successful key pairs from that page. A failed callback cannot roll back a completed S3 operation. Reconcile out-of-band changes through the provider's own events or an inventory scan.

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

For Payload CMS v3, import `@gonja/ui/payload.css` (shipped in dist with `sideEffects: ["**/*.css"]`) and optionally add the `gonja-payload` class to your themed container. The stylesheet automatically responds to Payload's `html[data-theme]`.

## React

The standalone app mounts the React wrapper. `@gonja/react` keeps `'use client'` in its compiled output and lazy-loads `@gonja/ui` in the browser.

```tsx
'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@gonja/ui/client'
import { GonjaExplorer, GonjaPickerModal, type Locale, type SelectedAsset } from '@gonja/react'

export function MediaField({
  locale,
  onChange,
}: {
  locale: Locale
  onChange: (asset: SelectedAsset) => void
}) {
  const client = useMemo(() => createClient({ baseUrl: '/api/gonja' }), [])
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Choose cover
      </button>
      <GonjaPickerModal
        client={client}
        open={open}
        locale={locale}
        accept="image/*"
        onClose={(selection) => {
          setOpen(false)
          if (selection?.[0]) onChange(selection[0])
        }}
      />
      <GonjaExplorer client={client} locale={locale} height={640} />
    </>
  )
}
```

Changing `<GonjaExplorer locale>` calls `handle.update` with no teardown, and an open `<GonjaPickerModal locale>` follows prop changes live. For imperative React usage, `useGonjaPicker(client)` returns a stable function accepting the same picker options. Pass an `AbortSignal` to dismiss a programmatic picker when its host unmounts.
