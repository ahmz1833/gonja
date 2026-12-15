---
title: '@gonja/core'
nav: '@gonja/core'
description: API reference for @gonja/core and @gonja/core/contracts — S3 profiles, storage service, validation, and shared types.
---

# `@gonja/core`

`@gonja/core` implements multi-profile S3 object operations, direct-upload SigV4 signing, safe copy-verify-delete moves, bucket policy diffs, and shared contracts. Requires Node.js `>=22.13.0`.

## Entry points

| Import path             | Exports                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `@gonja/core`           | `createStorage`, `validateKey`, `validatePrefix`, and all types/constants from `@gonja/core/contracts`.              |
| `@gonja/core/contracts` | Zero-dependency contract types, `permissions`, and `GonjaError` (safe to import in both server and browser bundles). |

## `createStorage(profiles)`

```ts
import { createStorage, type Profile, type StorageService } from '@gonja/core'

const storage: StorageService = createStorage(profiles)
```

Creates an isolated `S3Client` per profile. When a profile defines `presignEndpoint`, a second `S3Client` (sharing `region`, `credentials`, and `forcePathStyle`) is created solely for local SigV4 presigning (`signPut`, `signPart`, `signGet`, `preview`, and share redirects); all network requests continue using `endpoint`.

### `Profile` and `Bucket`

```ts
export interface Bucket {
  name: string
  publicBaseUrl?: string
}

export interface Profile {
  id: string
  label?: string
  region: string
  endpoint?: string
  presignEndpoint?: string
  forcePathStyle?: boolean
  credentials?: {
    accessKeyId: string
    secretAccessKey: string
    sessionToken?: string
  }
  buckets: Bucket[]
}
```

- `id`: matches `/^[\w.-]+$/`, unique across profiles.
- `region`: matches `/^[a-z0-9-]+$/`.
- `endpoint` / `presignEndpoint` / `publicBaseUrl`: absolute `http://` or `https://` URLs without query strings, fragments, or embedded credentials.
- `credentials`: optional; omit to use the AWS SDK default credential provider chain.

## `StorageService` methods

Every method returns a `Promise` and throws `GonjaError` on failure.

| Method            | Input                                                                                            | Output                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `list`            | `ListInput` (`profileId`, `bucket`, `prefix`, `search?`, `sort?`, `order?`, `cursor?`, `limit?`) | `Listing` (`folders`, `files`, `cursor?`)                 |
| `stat`            | `Target`                                                                                         | `Details` (`Asset` + `metadata`, `tags`, `cacheControl?`) |
| `folder`          | `Target` (key ending in `/`)                                                                     | `void`                                                    |
| `remove`          | `Target`                                                                                         | `void`                                                    |
| `edit`            | `Target & { metadata?; tags?; contentType?; cacheControl? }`                                     | `Details`                                                 |
| `move`            | `Target & { destination: string; overwrite?: boolean }`                                          | `Asset`                                                   |
| `moveFolder`      | `Target & { destination: string; after?: string; limit?: number }`                               | `MoveResult` (`moved`, `failures`, `nextAfter?`)          |
| `signPut`         | `UploadInput` (`Target & { contentType; size; overwrite? }`)                                     | `SignedPut` (`{ url, headers }`)                          |
| `startMultipart`  | `UploadInput`                                                                                    | `{ uploadId: string }`                                    |
| `signPart`        | `Multipart & { partNumber: number; size: number }`                                               | `SignedPut`                                               |
| `finishMultipart` | `Multipart & { parts: UploadPart[]; overwrite?: boolean }`                                       | `Asset`                                                   |
| `abortMultipart`  | `Multipart`                                                                                      | `void`                                                    |
| `pending`         | `Location & { prefix: string; olderThanSeconds?: number }`                                       | `PendingUpload[]`                                         |
| `publicUrl`       | `Target`                                                                                         | `{ url: string }`                                         |
| `signGet`         | `Target & { ttlSeconds: number; forceDownload?: boolean; filename?: string }`                    | `{ url: string }`                                         |
| `policy`          | `Location`                                                                                       | `{ policy: Policy }`                                      |
| `previewPolicy`   | `Location & { change: PolicyChange }`                                                            | `PolicyPreview` (`before`, `after`, `diff`, `revision`)   |
| `applyPolicy`     | `Location & { change: PolicyChange; revision: string }`                                          | `PolicyPreview`                                           |

## Key contracts & validation

```ts
export const permissions = [
  'bucket:list',
  'object:read',
  'object:upload',
  'object:mutate',
  'object:delete',
  'link:presign',
  'link:share',
  'policy:read',
  'policy:write',
  'audit:read',
  'upload:cleanup',
] as const

export type Permission = (typeof permissions)[number]

export interface Actor {
  id: string
  label?: string
  permissions: readonly Permission[]
  allowedPrefixes?: readonly string[]
  allowedBuckets?: readonly Location[]
}

export class GonjaError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    options?: ErrorOptions,
  )
}
```

- `validateKey(key: string)`: rejects empty keys, keys exceeding 1024 UTF-8 bytes, backslashes, control characters, leading/trailing whitespace in path segments, and `.` / `..` segments.
- `validatePrefix(prefix: string)`: accepts `''` (bucket root) or a valid key ending with `/`.
