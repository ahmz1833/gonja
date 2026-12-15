---
title: Share links
nav: Share links
description: Issue revocable, time-limited, quota-enforced share links with createShareHandler and shareBaseUrl.
---

# Share links

Gonja supports three kinds of object links so you can pick the right level of control for each use case:

| Link type                       | Revocable?                     | Download quota?           | Audited on download?                      | Typical use                               |
| ------------------------------- | ------------------------------ | ------------------------- | ----------------------------------------- | ----------------------------------------- |
| Public URL (`publicUrl`)        | No (follows bucket/CDN policy) | No                        | No                                        | Published images and static CDN assets    |
| Presigned GET (`signGet`)       | No (expires at TTL)            | No                        | Creation only                             | Short-lived direct downloads and previews |
| Revocable share (`createShare`) | Yes, immediately               | Optional (`maxDownloads`) | Yes (`accessShare` with hashed `shareId`) | External sharing, press kits, gated files |

## How revocable shares work

1. An actor with `link:share` calls `createShare` for a specific file key with `ttlSeconds`, optional `maxDownloads`, and optional `forceDownload`.
2. `@gonja/server` verifies the object exists, generates a 24-byte `base64url` token, stores the grant in `StateStore`, and returns the full share URL `${shareBaseUrl}/${token}`.
3. When a recipient requests `GET /s/{token}` (anonymously), Gonja checks expiry, revocation, and quota, optionally re-checks the creator's current permissions via `resolveShareCreator`, runs `guard`, signs a short-lived S3 GET URL (at most 60 seconds, capped by remaining share lifetime), and atomically increments `downloadCount` via `store.consumeShare`.
4. The server responds with `302 Found` and `Location: <signed S3 URL>`, plus `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.

> [!NOTE]
> Signing happens before `consumeShare` so an S3 error does not waste a download, and the signed URL is never returned unless `consumeShare` succeeds atomically.

## Configuring `shareBaseUrl` and `createShareHandler`

Set `shareBaseUrl` on `createHandler` to an absolute HTTPS URL (such as `'https://example.org/s'`) or a root-relative path (`'/s'`). If omitted, it defaults to `${basePath}/s` (e.g. `/api/gonja/s`).

```ts title="lib/gonja.ts"
import { createHandler } from '@gonja/server'

export const gonja = createHandler({
  profiles,
  store,
  resolveActor,
  resolveShareCreator,
  basePath: '/api/gonja',
  shareBaseUrl: 'https://example.org/s',
  maxShareTtlSeconds: 30 * 86_400, // optional cap (default 365 days)
})
```

Mount `createShareHandler(gonja)` at `/s/[token]` so recipients get clean URLs instead of `/api/gonja/s/{token}`:

```ts title="app/s/[token]/route.ts"
import { createShareHandler } from '@gonja/server'
import { gonja } from '@/lib/gonja'

export const runtime = 'nodejs'
export const GET = createShareHandler(gonja)
```

`createShareHandler` accepts either an existing `GonjaHandler` or a `ServerConfig`. It extracts the token from `context.params.token` (supporting both synchronous and `Promise` params in Next.js 15+) or falls back to the last URL path segment. Non-`GET` methods receive `405 Method Not Allowed`.

`createHandler` continues serving `GET {basePath}/s/{token}` alongside `/s/{token}` for backwards compatibility.

## Standalone share URLs

In the standalone Docker app, set `GONJA_SHARE_BASE_URL` (defaults to `${GONJA_ORIGIN}/s`). The standalone HTTP server serves both `GET /s/:token` and `GET /api/gonja/s/:token`.

## Re-evaluating creator permissions

Pass `resolveShareCreator(actorId)` to `createHandler` when revoking a user's account or narrowing their prefix scope should immediately invalidate shares they previously created:

```ts
resolveShareCreator: async (actorId) => {
  const user = await db.users.findById(actorId)
  if (!user || user.disabled) return null
  return actorFor(user)
}
```

If `resolveShareCreator` returns `null`, or if the user no longer holds `link:share` or access to the share's bucket/prefix, redemption fails with `410 SHARE_UNAVAILABLE`.

## Listing and revoking shares

Both `shares` and `audit` paginate using a `{ at, id }` cursor (`before`):

```ts
// List active and historical shares for a prefix or an exact file key
const page1 = await client.request('shares', {
  profileId: 'origin',
  bucket: 'images',
  prefix: 'editorial/', // or exact key 'editorial/report.pdf'
  limit: 50,
})

const last = page1.at(-1)
const page2 = last
  ? await client.request('shares', {
      profileId: 'origin',
      bucket: 'images',
      prefix: 'editorial/',
      limit: 50,
      before: { at: last.createdAt, id: last.token },
    })
  : []

// Revoke a share immediately
await client.request('revokeShare', { token: page1[0].token })
```

> [!WARNING]
> Treat share tokens and pagination cursors containing tokens as secrets. Configure your reverse proxy to omit `/s/` path parameters from access logs, and remember that a share targets a key — replacing the object at that key changes what the share serves.
