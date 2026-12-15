---
title: Security, RBAC & audit
nav: Security, RBAC & audit
description: Configure permissions, bucket and prefix scopes, custom guards, audit trails, and CSRF/XSS protections.
---

# Security, RBAC & audit

Gonja enforces authorization on every request inside `@gonja/server`. The browser never receives S3 credentials, internal endpoints, or unpermitted bucket names.

## Permissions

Gonja defines 11 granular permissions in `permissions` (`@gonja/core/contracts`):

| Permission       | Grants access to actions                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `bucket:list`    | `list`                                                                                        |
| `object:read`    | `stat`, `publicUrl`, `preview`                                                                |
| `object:upload`  | `signPut`, `startMultipart`, `signPart`, `finishMultipart`, `confirmUpload`, `abortMultipart` |
| `object:mutate`  | `folder`, `edit`, `move`, `moveFolder`, and `overwrite: true` on uploads or moves             |
| `object:delete`  | `remove`                                                                                      |
| `link:presign`   | `signGet`                                                                                     |
| `link:share`     | `createShare`, `revokeShare`, `shares`                                                        |
| `policy:read`    | `policy`                                                                                      |
| `policy:write`   | `previewPolicy`, `applyPolicy`                                                                |
| `audit:read`     | `audit`                                                                                       |
| `upload:cleanup` | `pending`, `abortMultipart`                                                                   |

> [!NOTE]
> Replacement uploads (`overwrite: true` on `signPut`, `startMultipart`, or `finishMultipart`) require **both** `object:upload` and `object:mutate`.

## Bucket and prefix scopes

An `Actor` can be restricted by `allowedBuckets` and `allowedPrefixes`:

```ts title="lib/actor.ts"
import type { Actor } from '@gonja/core/contracts'

const editor: Actor = {
  id: 'user-42',
  label: 'Editorial desk',
  permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate', 'link:share'],
  allowedBuckets: [{ profileId: 'origin', bucket: 'images' }],
  allowedPrefixes: ['editorial/', 'campaigns/2026/'],
}
```

Scope rules enforced by `parseActor` and `checkOperation`:

- **Omitted allowlist** (`undefined`): unrestricted across configured profiles/prefixes.
- **Empty allowlist** (`[]`): denies all resources (`session` returns no buckets).
- **Prefixes**: every entry in `allowedPrefixes` must end with `/` (or be `''` for root) and pass `validatePrefix`. Both source and destination keys in `move` and `moveFolder` must be in scope on every page.
- **Bucket-wide operations**: any actor with `allowedPrefixes` set automatically has `policy:read`, `policy:write`, and `upload:cleanup` stripped by `parseActor`, because bucket policies and global upload cleanup affect the entire bucket.

## Custom `guard(context)`

Supply `guard` to `createHandler` for tenant checks, IP allowlists, maintenance read-only locks, or per-object rules. It runs **after** built-in permission and scope checks, receives a deep clone of the operation input, and **only an explicit `true`** permits the request.

```ts title="lib/guard.ts"
import type { PermissionGuard } from '@gonja/server'

export const guard: PermissionGuard = async (context) => {
  if (context.action === 'accessShare') {
    // Restrict anonymous share downloads by corporate IP or header
    return context.request.headers.get('x-allow-public-share') !== 'deny'
  }
  // Example: freeze destructive writes during backup windows
  if (isReadOnlyWindow() && ['remove', 'move', 'moveFolder', 'applyPolicy'].includes(context.action)) {
    return false
  }
  return true
}
```

## Audit trail

Every authenticated operation (except `session`) and every anonymous share redemption (`accessShare`) writes an `AuditEvent` to `StateStore` with:

- `id`, `actorId` (`'anonymous'` for share redemptions), `action`, `at` (UTC ISO timestamp)
- `profileId`, `bucket`, `key`
- `success` (`true` or `false`) and sanitized `detail` (e.g. `destination`, `moved`, `failures`, `appliedHash`, or irreversible SHA-256 `shareId` digest — never raw share tokens)

> [!IMPORTANT]
> If writing the audit event fails, the handler returns an error even if S3 already committed the change. Verify the target before retrying mutations.

## Host hardening checklist

1. **CSRF protection**: verify the `Origin` header on `POST {basePath}/*` and/or pass a CSRF token via `createClient({ headers: () => ({ 'x-csrf-token': ... }) })`. Never trust user roles from request headers or form fields.
2. **Isolated content origin**: serve untrusted user uploads (especially HTML and SVG) from a separate domain or CDN origin, never under your admin app's origin.
3. **Bucket policy safety**: Gonja blocks anonymous write statements (`s3:PutObject`, `s3:DeleteObject`, `s3:*`) in custom policies and uses revision comparison to prevent stale writes, but always review the line diff before applying changes.
4. **Private diagnostics**: pass `onError` on `createHandler` to log internal 5xx errors server-side; the HTTP response always strips provider details and returns a safe `{ error: { code, message } }`.
5. **Security headers**: `@gonja/server` sets `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and `X-Robots-Tag: noindex, nofollow` on every response.
