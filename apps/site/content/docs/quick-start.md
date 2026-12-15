---
title: Quick start
nav: Quick start
description: Install Gonja, mount the server handler, and open the explorer or picker in minutes.
---

# Quick start

Get a working Gonja server route, state store, and browser explorer running in three files.

## 1. Install the packages

Install the server and UI packages (add `@gonja/react` if your frontend uses React):

```bash
pnpm add @gonja/server @gonja/ui
# Optional React bindings:
pnpm add @gonja/react
```

`@gonja/core` is pulled in transitively by `@gonja/server`. If you import types such as `Profile` or `permissions` directly in your server code, install `@gonja/core` alongside it:

```bash
pnpm add @gonja/core
```

## 2. Create the handler

Configure at least one storage profile, a state store for shares and audit records, and an `resolveActor` function that maps your existing session to a Gonja `Actor`.

```ts title="lib/gonja.ts"
import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions, type Actor } from '@gonja/core/contracts'
import { getUserFromSession } from './auth'

export const gonja = createHandler({
  profiles: [
    {
      id: 'media',
      label: 'Media',
      region: 'us-east-1',
      endpoint: 'http://127.0.0.1:19000',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
      },
      buckets: [{ name: 'images', publicBaseUrl: 'https://cdn.example.org/images' }, { name: 'vault' }],
    },
  ],
  store: await createPostgresStore(process.env.DATABASE_URL!, { schema: 'gonja' }),
  resolveActor: async (request): Promise<Actor | null> => {
    const user = await getUserFromSession(request)
    if (!user) return null
    return { id: user.id, label: user.name, permissions }
  },
  basePath: '/api/gonja',
  shareBaseUrl: 'https://example.org/s',
})
```

> [!TIP]
> For single-node apps or local prototyping without PostgreSQL, swap `createPostgresStore` for `createSqliteStore('data/gonja.sqlite')` from `@gonja/server/sqlite`, which uses Node's built-in `node:sqlite`.

## 3. Mount the routes

`createHandler` returns a Web-standard `Request → Response` function. Mount it at a catch-all route and expose clean `/s/{token}` share links with `createShareHandler`:

```ts title="app/api/gonja/[...action]/route.ts"
import { gonja } from '@/lib/gonja'

export const runtime = 'nodejs'
export { gonja as GET, gonja as POST }
```

```ts title="app/s/[token]/route.ts"
import { createShareHandler } from '@gonja/server'
import { gonja } from '@/lib/gonja'

export const runtime = 'nodejs'
export const GET = createShareHandler(gonja)
```

## 4. Mount the explorer or picker

Give the explorer container an explicit height (`height: min(80dvh, 800px)` or a fixed pixel value) and pass a client pointing at your handler:

```ts title="assets.ts"
import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({
  baseUrl: '/api/gonja',
  locale: 'en',
})

// Mount the full explorer in Shadow DOM
const handle = mountExplorer(document.querySelector('#assets')!, client)

// Or open the modal picker anywhere in your app
const picked = await client.openPicker({ accept: 'image/*', multiple: true })
if (picked) {
  const url = await client.resolveUrl(picked[0], { mode: 'public' })
  console.log(picked[0].key, picked[0].mimeType, url)
}
```

## 5. Configure bucket CORS

Direct browser uploads require S3 CORS on every bucket, and multipart uploads require `ETag` in `ExposeHeaders`:

```json title="cors.json"
[
  {
    "AllowedOrigins": ["https://example.org"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag", "Content-Disposition", "Content-Length"],
    "MaxAgeSeconds": 600
  }
]
```

## Next steps

- [Next.js App Router](/docs/nextjs/) for CSRF checks, session wiring, and route handlers
- [Payload CMS v3](/docs/payload/) for a custom `/admin/assets` view with native theme and locale sync
- [Imperative client](/docs/client/) for bridging Gonja to rich-text editors and CMS media fields
- [Split-horizon endpoints](/docs/split-horizon/) if your container reaches MinIO over an internal hostname
