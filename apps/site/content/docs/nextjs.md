---
title: Next.js App Router
nav: Next.js App Router
description: Mount Gonja inside Next.js App Router with catch-all API routes, clean /s/[token] share links, and client components.
---

# Next.js App Router

Gonja's server handler accepts standard `Request` and Next.js `NextRequest` objects directly — including the second route-handler `context` argument — so mounting it in Next.js App Router requires no adapter glue.

## 1. Initialize the handler once

Create the state store and handler in a server-only module so connection pools and S3 clients are reused across requests. Use `shareBaseUrl` to emit short, clean share links at `/s/{token}`.

```ts title="lib/gonja.ts"
import { createHandler } from '@gonja/server'
import { createPostgresStore } from '@gonja/server/postgres'
import { permissions, type Actor, type Profile } from '@gonja/core/contracts'
import { getUserFromSession, getUserById } from '@/lib/auth'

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

function actorFor(user: { id: string; name?: string; role: string } | null): Actor | null {
  if (!user) return null
  if (user.role === 'admin') return { id: user.id, label: user.name, permissions }
  if (user.role !== 'editor') return null
  return {
    id: user.id,
    label: user.name,
    permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate', 'link:share'],
    allowedBuckets: [{ profileId: 'origin', bucket: 'images' }],
    allowedPrefixes: ['editorial/'],
  }
}

const storePromise = createPostgresStore(process.env.DATABASE_URL!, { schema: 'gonja' })

export const gonjaPromise = storePromise.then((store) =>
  createHandler({
    profiles,
    store,
    basePath: '/api/gonja',
    shareBaseUrl: process.env.APP_ORIGIN + '/s',
    resolveActor: async (request) => actorFor(await getUserFromSession(request)),
    resolveShareCreator: async (actorId) => actorFor(await getUserById(actorId)),
    maxPresignTtlSeconds: 3600,
    onError: (error) => console.error('[gonja]', error),
  }),
)
```

> [!TIP]
> If your Next.js app already creates a shared `pg.Pool` (for example via Drizzle or Prisma), pass that pool directly to `createPostgresStore(pool, { schema: 'gonja' })` so Gonja shares your connections and never closes the host pool. See [PostgreSQL & SQLite](/docs/postgres/).

## 2. Mount the catch-all API route

Create `app/api/gonja/[...action]/route.ts`. Always export `runtime = 'nodejs'` and check the request `Origin` header on `POST` requests to guard against cross-site request forgery.

```ts title="app/api/gonja/[...action]/route.ts"
import { gonjaPromise } from '@/lib/gonja'

export const runtime = 'nodejs'

const appOrigin = process.env.APP_ORIGIN!

export async function POST(request: Request) {
  if (request.headers.get('origin') !== appOrigin) {
    return Response.json(
      { error: { code: 'FORBIDDEN', message: 'Invalid request origin.' } },
      { status: 403 },
    )
  }
  const handler = await gonjaPromise
  return handler(request)
}

export async function GET(request: Request) {
  const handler = await gonjaPromise
  return handler(request)
}
```

If you initialize `gonja` with top-level `await`, you can also export the handler directly:

```ts title="app/api/gonja/[...action]/route.ts"
import { gonja } from '@/lib/gonja'

export const runtime = 'nodejs'
export { gonja as GET, gonja as POST }
```

## 3. Mount the clean share route

Use `createShareHandler` at `app/s/[token]/route.ts` to redeem revocable shares at `/s/{token}`. It supports both Next.js 14 synchronous `params` and Next.js 15+ async `Promise<params>`, enforces `GET` only (`405` otherwise), and redirects with a short-lived signed S3 URL.

```ts title="app/s/[token]/route.ts"
import { createShareHandler } from '@gonja/server'
import { gonjaPromise } from '@/lib/gonja'

export const runtime = 'nodejs'

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const shareHandler = createShareHandler(await gonjaPromise)
  return shareHandler(request, context)
}
```

> [!NOTE]
> `createHandler` continues to serve `GET /api/gonja/s/{token}` for compatibility even when `shareBaseUrl` points to `/s`.

## 4. Render the explorer in a Client Component

Import `@gonja/react` and `@gonja/ui/client` inside a `'use client'` component. Neither package touches `window`, `document`, or `HTMLElement` at import time, and `@gonja/react` keeps its `'use client'` directive in dist.

```tsx title="app/admin/assets/AssetsView.tsx"
'use client'
import { useMemo } from 'react'
import { createClient } from '@gonja/ui/client'
import { GonjaExplorer } from '@gonja/react'

export function AssetsView({ locale }: { locale: 'en' | 'fa' }) {
  const client = useMemo(
    () =>
      createClient({
        baseUrl: '/api/gonja',
        locale,
        headers: () => ({ 'x-csrf-token': readCsrfCookie() }),
      }),
    [],
  )

  return <GonjaExplorer client={client} locale={locale} height="calc(100dvh - 4rem)" />
}
```

Changing the `locale` prop updates direction, language, and labels in place without unmounting the explorer or losing the current folder and scroll position.

## 5. Content Security Policy

If your Next.js app sends a strict `Content-Security-Policy` header, allow:

- `connect-src`: your S3 `presignEndpoint` origin (for direct `PUT` uploads and text previews)
- `img-src` and `media-src`: your S3 `presignEndpoint` origin, CDN `publicBaseUrl` origin, `blob:`, and `data:`
- `worker-src 'self' blob:`: required for lazy first-page PDF previews
