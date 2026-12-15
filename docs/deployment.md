# Standalone deployment

Build from the repository root.

```sh
docker build -t gonja:local -f apps/standalone/Dockerfile .
```

Create a profile file outside the repository. The following example uses a path-style endpoint and a separate AWS profile. For ArvanCloud, set the endpoint, region and path-style option to the values for your storage zone. For MinIO, use a URL reachable from both the app and the browser. The endpoint, host and path must be the same as those signed by the server. Rewriting the URL after signing can invalidate the signature.

```json
[
  {
    "id": "origin",
    "label": "Media",
    "endpoint": "https://objects.example.com",
    "region": "us-east-1",
    "forcePathStyle": true,
    "credentials": {
      "accessKeyId": "REPLACE_WITH_ACCESS_KEY",
      "secretAccessKey": "REPLACE_WITH_SECRET_KEY"
    },
    "buckets": [
      { "name": "images", "publicBaseUrl": "https://cdn.example.com/images" },
      { "name": "vault" }
    ]
  },
  {
    "id": "aws",
    "region": "eu-west-1",
    "buckets": [{ "name": "my-private-archive" }]
  }
]
```

Without explicit credentials the SDK uses its credential provider chain. A temporary credential can include `sessionToken`. A bucket public base URL must include any bucket path needed by the CDN. It does not change bucket permissions.

Mount the profile and password files read-only and make them readable by the container's unprivileged Node user. This example expects TLS termination at a reverse proxy that preserves the external Host and Origin headers. Replace the origin with the externally visible scheme, host and optional port, without a trailing slash.

```sh
docker run --rm -p 127.0.0.1:4311:4311 \
  -e GONJA_ORIGIN=https://assets.example.com \
  -e GONJA_PROFILES_FILE=/run/secrets/profiles.json \
  -e GONJA_ADMIN_PASSWORD_FILE=/run/secrets/password \
  -v "$PWD/profiles.json:/run/secrets/profiles.json:ro" \
  -v "$PWD/password:/run/secrets/password:ro" \
  -v gonja-data:/data gonja:local
```

| Variable | Meaning |
| --- | --- |
| `GONJA_ORIGIN` | External origin for CSRF checks, secure cookies and share URLs. Defaults to loopback HTTP on the chosen port. |
| `GONJA_PROFILES_FILE` or `GONJA_PROFILES` | JSON profile array, file takes precedence |
| `GONJA_ADMIN_USER` | Standalone administrator username, default `admin` |
| `GONJA_ADMIN_PASSWORD_FILE` or `GONJA_ADMIN_PASSWORD` | Password of 12–512 characters, file takes precedence |
| `DATABASE_URL` | PostgreSQL connection string, including required TLS settings |
| `SQLITE_PATH` | SQLite file when PostgreSQL is unset, default `data/gonja.sqlite` or `/data/gonja.sqlite` in Docker |
| `HOST`, `PORT` | HTTP listener, default `127.0.0.1:4311` outside Docker |
| `GONJA_LOCAL=1` | Opt in to local test profiles only when no profiles are configured |

The standalone app has one operator account. Sessions are random server-side tokens, expire after eight hours and are cleared at process restart. Use one replica or sticky sessions. For multiple identity providers, persistent sessions or custom roles, supply a host resolver to the handler. Login throttling uses the immediate peer IP. Configure limits at the edge when many users share a proxy. Serve the UI and API over HTTPS. The health check is `GET /healthz`.

SQLite enables WAL. For PostgreSQL, grant permission to create the two Gonja tables and their indexes on first use. Back up these tables with your normal database tools. They contain usable share tokens. Keep database access, application logs, browser traces and object URLs private. Protect and rotate the storage credentials separately. Avoid logging share URLs at the proxy.

## Storage and CORS

Configure only your application's browser origins. An example S3 CORS rule follows.

```json
[
  {
    "AllowedOrigins": ["https://assets.example.com"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag", "Content-Disposition", "Content-Length"],
    "MaxAgeSeconds": 600
  }
]
```

Use an isolated origin for untrusted uploaded content. In particular, do not host arbitrary HTML or SVG under the admin origin. Allow the storage origin in the host application's image, media and connection policies. Allow same-origin and blob workers for the first-page PDF preview. The full document opens in a separate tab. Leave public access blocked unless explicitly needed. Grant only the actions required for the chosen features. Object details and upload confirmation read tags. Cleanup requires listing and aborting multipart uploads. Policy changes require bucket policy privileges and can be blocked by provider settings.

## Operational limits

- A share download counts an authorized redirect. The consumer can reuse that signed target during its short lifetime of at most 60 seconds. Revoking the share blocks future redirects. Permanent URLs and already signed URLs are independent of the share. Share records address a key and will refer to a replacement object at that key.
- Single and multipart PUTs go straight to storage. The app audits signing and completion calls. Enable provider access logs for direct requests that never report completion. Configure a bucket lifecycle rule to expire incomplete multipart uploads as a backstop.
- A move copies and verifies before deleting. S3 has no atomic multi-key rename. A batch can partially succeed. Inspect failures and retry the retained sources. The tested MinIO build ignored conditional deletion. With providers that ignore this condition, an external write between the final source check and deletion can be lost. Avoid concurrent writers for moves and policy edits. Enable object versioning and backups where recovery matters.
- Native S3 uses CopyObject for objects up to the single-copy limit. Larger objects use server-side multipart byte-range copies. Custom endpoints also use conditional multipart completion for no-overwrite moves because some providers ignore copy conditions. Empty objects on that path use a conditional empty PUT. When checksums differ, verification may stream both objects through the server.
- Name-ascending pagination can use native S3 ordering. Sorting by size, date or reverse order scans the current virtual directory to produce each globally ordered page. Add a host index for large catalogs.
- Policy presets replace the entire bucket policy. Review the diff for grants you would lose. A private preset removes the bucket policy. ACLs, CDN rules, account policies and other access paths may still grant access. Policy revision checks cannot serialize independent administrators outside the process.
