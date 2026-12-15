---
title: Requirements
nav: Requirements
description: Node.js, browser, database, and S3 storage requirements for Gonja libraries and standalone deployments.
---

# Requirements

Review runtime, browser, database, and object storage requirements before embedding Gonja or deploying the standalone container.

## Node.js

| Target                                                      | Minimum Node.js | Notes                                                                                              |
| ----------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------- |
| `@gonja/core`, `@gonja/server`, `@gonja/ui`, `@gonja/react` | `>=22.13.0`     | Libraries declare `"node": ">=22.13.0"` because `node:sqlite` is unflagged from Node 22.13 onward. |
| Standalone app & Docker image                               | Node 24         | `apps/standalone/Dockerfile` builds and runs on `node:24-alpine`.                                  |
| Local development workbench                                 | Node 24         | Uses the same runtime as the standalone server.                                                    |

All packages are pure **ESM** (`"type": "module"`) with bundled TypeScript `.d.ts` declarations. No CommonJS entry points are published.

> [!IMPORTANT]
> In Next.js App Router, always export `export const runtime = 'nodejs'` from your Gonja route handlers. Edge runtimes do not support `@aws-sdk/client-s3`, `pg`, or `node:sqlite`.

## React (optional)

`@gonja/react` declares peer dependencies on `react >=18` and `react-dom >=18`. It works with both React 18 and React 19, preserves the `'use client'` directive in compiled output, and never touches `window`, `document`, or `HTMLElement` on import.

## Browsers

`@gonja/ui` targets modern evergreen browsers with:

- ES2022 modules and Shadow DOM v1
- CSS Container Queries (`container-type: inline-size`) and logical properties (`margin-inline`, `inset-inline-start`)
- `Intl.NumberFormat` (with `style: 'unit'`), `Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`, and `Intl.PluralRules`
- `AbortSignal.any` and `AbortSignal.timeout` for multipart upload cancellation and cleanup
- Blob workers (optional, used lazily for first-page PDF previews via `pdfjs-dist`)

## State store

Gonja persists revocable share grants and audit events in a `StateStore`:

- **PostgreSQL** (`@gonja/server/postgres`): recommended for production and multi-replica hosts. Uses `pg` (`>=8`) or any duck-typed `PgPoolLike` pool. Supports isolated schemas (`schema: 'gonja'`) and custom table prefixes.
- **SQLite** (`@gonja/server/sqlite`): uses Node's built-in `node:sqlite` with WAL mode (`busy_timeout=5000`). Ideal for single-replica standalone deployments.
- **Memory** (`createMemoryStore` from `@gonja/server`): synchronous, non-persistent store intended for unit tests and local demos.

## Object storage

Any S3-compatible endpoint supporting SigV4 presigned URLs (`PutObject`, `GetObject`, `UploadPart`) works with Gonja:

- MinIO (self-hosted, path-style)
- ArvanCloud Object Storage
- AWS S3
- Cloudflare R2, DigitalOcean Spaces, Ceph RGW, Garage, and other S3-compatible providers

Buckets used for browser uploads must have CORS configured to allow `GET`, `HEAD`, and `PUT` from your app origin and expose the `ETag` response header. See [Storage providers](/docs/providers/) for provider-specific notes.
