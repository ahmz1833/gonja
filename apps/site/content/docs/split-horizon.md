---
title: Split-horizon endpoints
nav: Split-horizon endpoints
description: Sign browser-reachable S3 URLs with presignEndpoint while keeping server-to-S3 traffic on an internal network.
---

# Split-horizon endpoints

In Docker Compose, Kubernetes, or VPC deployments, your server container often reaches MinIO or S3 over an internal address such as `http://minio:9000`, while browsers can only reach it through a public reverse proxy such as `https://s3.example.org`.

SigV4 signatures include the `Host` header. If your server signs a URL against `http://minio:9000` and you rewrite the hostname afterward, S3 rejects the signature with `403 SignatureDoesNotMatch`.

## How `presignEndpoint` works

Each `Profile` accepts two endpoint fields:

| Field             | Used for                                                                                                                       | Default                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| `endpoint`        | All server-to-S3 network calls (`list`, `stat`, `move`, `remove`, `edit`, `startMultipart`, `finishMultipart`, `policy`, etc.) | AWS native endpoint      |
| `presignEndpoint` | Local SigV4 presigning only (`signPut`, `signPart`, `signGet`, `preview`, and share redirects)                                 | Falls back to `endpoint` |

When `presignEndpoint` is set, `@gonja/core` constructs a second `S3Client` with the exact same `region`, `credentials`, and `forcePathStyle`, pointed at `presignEndpoint`. That second client never opens a network socket — it signs URLs locally using the public host so the browser can talk directly to the public endpoint without signature mismatches.

```ts title="lib/gonja.ts"
import type { Profile } from '@gonja/core/contracts'

export const profiles: Profile[] = [
  {
    id: 'origin',
    label: 'Media',
    region: 'us-east-1',
    // Fast private container-to-container network
    endpoint: 'http://minio:9000',
    // Public HTTPS reverse proxy reachable by browsers
    presignEndpoint: 'https://s3.example.org',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.MINIO_ACCESS_KEY!,
      secretAccessKey: process.env.MINIO_SECRET_KEY!,
    },
    buckets: [{ name: 'images', publicBaseUrl: 'https://cdn.example.org/images' }, { name: 'vault' }],
  },
]
```

## Reverse proxy requirements

Your reverse proxy in front of `https://s3.example.org` must forward the external `Host` header unchanged to MinIO (or match what MinIO expects for signature verification):

```ini title="nginx.conf"
location / {
  proxy_pass http://minio:9000;
  proxy_set_header Host $http_host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;

  # Allow large direct PUT uploads without buffering to proxy disk
  client_max_body_size 0;
  proxy_buffering off;
  proxy_request_buffering off;
}
```

> [!IMPORTANT]
> Set `proxy_request_buffering off` and `client_max_body_size 0` (or at least larger than your `multipartThreshold` / `partSize`) on the S3 proxy so browser uploads stream directly to storage without 413 errors or double-buffering.

## Common pitfalls

- **Path prefix rewriting**: Do not mount MinIO under a subpath like `https://example.org/s3/` if the proxy strips `/s3` before forwarding — the signed canonical URI will not match what MinIO verifies. Give S3 its own subdomain (`https://s3.example.org`).
- **Mismatched `forcePathStyle`**: Both `endpoint` and `presignEndpoint` share the profile's `forcePathStyle` flag. For MinIO behind a subdomain, keep `forcePathStyle: true`.
- **Standalone JSON profiles**: `presignEndpoint` works identically in `GONJA_PROFILES_FILE` / `GONJA_PROFILES` JSON for the standalone Docker image.
