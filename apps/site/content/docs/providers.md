---
title: Storage providers
nav: Storage providers
description: Configure MinIO, ArvanCloud, AWS S3, and other S3-compatible providers with required CORS headers.
---

# Storage providers

Gonja supports multiple storage profiles in a single deployment. Each profile maps an ID to an isolated AWS SDK v3 `S3Client` (plus an optional presigning client when `presignEndpoint` is set) and an allowlisted array of buckets.

## Required CORS configuration

Because browsers upload and preview directly against S3, every bucket must allow your application origin and expose the `ETag` response header. Multipart uploads read `ETag` from every part's `PUT` response; without it, Gonja fails with `CORS_ETAG`.

```json title="cors.json"
[
  {
    "AllowedOrigins": ["https://assets.example.org"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag", "Content-Disposition", "Content-Length"],
    "MaxAgeSeconds": 600
  }
]
```

> [!WARNING]
> Restrict `AllowedOrigins` to your exact admin origins rather than `*`, and never host untrusted user-uploaded HTML or SVG under the same origin as your admin panel.

## MinIO

MinIO uses path-style requests (`forcePathStyle: true`). When your app runs in Docker or Kubernetes alongside MinIO, set `endpoint` to the internal service address and `presignEndpoint` to the browser-reachable HTTPS URL. See [Split-horizon endpoints](/docs/split-horizon/).

```ts title="profiles.ts"
import type { Profile } from '@gonja/core/contracts'

export const minioProfile: Profile = {
  id: 'minio',
  label: 'MinIO Media',
  region: 'us-east-1',
  endpoint: 'http://minio:9000',
  presignEndpoint: 'https://s3.example.org',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY!,
    secretAccessKey: process.env.MINIO_SECRET_KEY!,
  },
  buckets: [
    { name: 'public-assets', publicBaseUrl: 'https://cdn.example.org/public-assets' },
    { name: 'private-vault' },
  ],
}
```

For MinIO server-wide CORS, set `MINIO_API_CORS_ALLOW_ORIGIN` to a comma-separated list of allowed origins (MinIO exposes `ETag` automatically when CORS origins are configured).

## ArvanCloud

ArvanCloud Object Storage provides S3-compatible endpoints per storage zone (for example `https://s3.ir-thr-at1.arvanstorage.ir` or `https://s3.ir-tbz-sh1.arvanstorage.ir`). Match `region`, `endpoint`, and `forcePathStyle` to your bucket's zone settings, and point `publicBaseUrl` at your ArvanCloud CDN domain if you front public assets with a CDN.

```ts title="profiles.ts"
import type { Profile } from '@gonja/core/contracts'

export const arvanProfile: Profile = {
  id: 'arvan',
  label: 'ArvanCloud Tehran',
  region: 'ir-thr-at1',
  endpoint: 'https://s3.ir-thr-at1.arvanstorage.ir',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.ARVAN_ACCESS_KEY!,
    secretAccessKey: process.env.ARVAN_SECRET_KEY!,
  },
  buckets: [
    { name: 'editorial-media', publicBaseUrl: 'https://cdn.example.ir/editorial-media' },
    { name: 'archive' },
  ],
}
```

Apply the CORS rule above to each ArvanCloud bucket via the ArvanCloud console or `aws s3api put-bucket-cors --endpoint-url https://s3.ir-thr-at1.arvanstorage.ir`.

## AWS S3

For native AWS S3, omit `endpoint` and `forcePathStyle`. Omit `credentials` as well to use the AWS SDK default credential provider chain (IAM roles for EC2/ECS/EKS, SSO, or environment variables).

```ts title="profiles.ts"
import type { Profile } from '@gonja/core/contracts'

export const awsProfile: Profile = {
  id: 'aws',
  label: 'AWS Europe',
  region: 'eu-west-1',
  buckets: [
    { name: 'acme-public-cdn', publicBaseUrl: 'https://d111111abcdef8.cloudfront.net' },
    { name: 'acme-private-vault' },
  ],
}
```

Minimum IAM actions for a full-featured bucket:

- Browsing & reading: `s3:ListBucket`, `s3:GetObject`, `s3:GetObjectTagging`
- Uploading & mutating: `s3:PutObject`, `s3:PutObjectTagging`, `s3:DeleteObject`
- Multipart cleanup: `s3:ListBucketMultipartUploads`, `s3:AbortMultipartUpload`
- Bucket policy management (optional): `s3:GetBucketPolicy`, `s3:PutBucketPolicy`, `s3:DeleteBucketPolicy`

## Other S3-compatible services

Cloudflare R2, DigitalOcean Spaces, Ceph RGW, Garage, and Backblaze B2 work with a custom `endpoint`, matching `region` (e.g. `'auto'` for R2), and `forcePathStyle` as required by the provider.

```ts title="profiles.ts"
export const r2Profile: Profile = {
  id: 'r2',
  label: 'Cloudflare R2',
  region: 'auto',
  endpoint: `https://${process.env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
  buckets: [{ name: 'assets', publicBaseUrl: 'https://assets.example.org' }],
}
```

> [!NOTE]
> `publicBaseUrl` is used only to construct display/public URLs (`${publicBaseUrl}/${encodedKey}`). It does not alter bucket permissions. Include any bucket path segment your CDN expects.
>
> Configure an S3 lifecycle rule on every bucket to abort incomplete multipart uploads after 7 days as an operational backstop.
