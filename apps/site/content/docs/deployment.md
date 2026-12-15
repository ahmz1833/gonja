---
title: Standalone deployment
nav: Standalone deployment
description: Deploy Gonja as a self-hosted Docker container, Docker Compose stack, or Kubernetes workload with every environment variable documented.
---

# Standalone deployment

Gonja ships a single-operator standalone server built on Node 24 (`apps/standalone/Dockerfile`). It serves the React explorer UI, the JSON API at `/api/gonja/*`, clean share links at `/s/:token`, and a health check at `GET /healthz`.

## Build the Docker image

Build from the repository root:

```bash
docker build -t gonja:local -f apps/standalone/Dockerfile .
```

The production image runs as the unprivileged `node` user on port `4311`, persists SQLite in `/data/gonja.sqlite` by default, and includes a built-in `HEALTHCHECK` against `http://127.0.0.1:$PORT/healthz`.

## Profile configuration file

Create a `profiles.json` file outside the repository and mount it read-only into the container:

```json title="profiles.json"
[
  {
    "id": "origin",
    "label": "Media",
    "endpoint": "http://minio:9000",
    "presignEndpoint": "https://s3.example.org",
    "region": "us-east-1",
    "forcePathStyle": true,
    "credentials": {
      "accessKeyId": "REPLACE_WITH_ACCESS_KEY",
      "secretAccessKey": "REPLACE_WITH_SECRET_KEY"
    },
    "buckets": [
      { "name": "images", "publicBaseUrl": "https://cdn.example.org/images" },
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

## Run with Docker

Make sure both mounted secret files are readable by the container's `node` user (UID 1000). Terminate TLS at a reverse proxy that preserves the external `Host` and `Origin` headers.

```bash
docker run --rm -p 127.0.0.1:4311:4311 \
  -e GONJA_ORIGIN=https://assets.example.org \
  -e GONJA_SHARE_BASE_URL=https://assets.example.org/s \
  -e GONJA_PROFILES_FILE=/run/secrets/profiles.json \
  -e GONJA_ADMIN_PASSWORD_FILE=/run/secrets/password \
  -v "$PWD/profiles.json:/run/secrets/profiles.json:ro" \
  -v "$PWD/password:/run/secrets/password:ro" \
  -v gonja-data:/data \
  gonja:local
```

## Docker Compose example

```yaml title="docker-compose.yml"
services:
  gonja:
    image: gonja:local
    restart: unless-stopped
    ports:
      - '127.0.0.1:4311:4311'
    environment:
      GONJA_ORIGIN: https://assets.example.org
      GONJA_SHARE_BASE_URL: https://assets.example.org/s
      GONJA_PROFILES_FILE: /run/secrets/profiles.json
      GONJA_ADMIN_USER: admin
      GONJA_ADMIN_PASSWORD_FILE: /run/secrets/admin_password
      DATABASE_URL: postgres://gonja:change-me@postgres:5432/gonja?sslmode=disable
    volumes:
      - ./profiles.json:/run/secrets/profiles.json:ro
      - ./admin_password:/run/secrets/admin_password:ro
    depends_on:
      postgres:
        condition: service_healthy
      minio:
        condition: service_healthy

  postgres:
    image: docker.io/library/postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: gonja
      POSTGRES_PASSWORD: change-me
      POSTGRES_DB: gonja
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U gonja']
      interval: 5s
      timeout: 3s
      retries: 20

  minio:
    image: quay.io/minio/minio:latest
    restart: unless-stopped
    command: server /data --console-address :9001
    environment:
      MINIO_ROOT_USER: minio-admin
      MINIO_ROOT_PASSWORD: change-me-strong-secret
      MINIO_API_CORS_ALLOW_ORIGIN: https://assets.example.org
    volumes:
      - miniodata:/data
    healthcheck:
      test: ['CMD', 'wget', '-q', '--spider', 'http://127.0.0.1:9000/minio/health/live']
      interval: 5s
      timeout: 3s
      retries: 20

volumes:
  pgdata:
  miniodata:
```

## Kubernetes notes

When running the standalone image in Kubernetes:

- Keep `replicas: 1` (or enable sticky sessions on your Ingress) because standalone sessions are in-memory random tokens that expire after 8 hours and reset on restart.
- Mount `profiles.json` and the admin password from a Kubernetes `Secret` (`readOnly: true`) and point `GONJA_PROFILES_FILE` and `GONJA_ADMIN_PASSWORD_FILE` at the mounted paths.
- Use `GET /healthz` for both `livenessProbe` and `readinessProbe`.
- Configure `DATABASE_URL` with PostgreSQL rather than SQLite if pods reschedule across nodes.
- For multi-user RBAC or SSO across replicas, embed `@gonja/server` inside your application instead of using the standalone login.

## Environment variables

Every environment variable read by `apps/standalone/src/server.ts` and `apps/shared/config.ts`:

| Variable                    | Default                                              | Description                                                                                                                                        |
| --------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GONJA_ORIGIN`              | `http://127.0.0.1:<PORT>`                            | External HTTP(S) origin (no trailing slash) used for `Host` and `Origin` CSRF checks, `Secure` session cookies, and default share URLs.            |
| `GONJA_SHARE_BASE_URL`      | `${GONJA_ORIGIN}/s`                                  | Base URL for generated share links (absolute HTTP(S) URL or root-relative path).                                                                   |
| `GONJA_PROFILES_FILE`       | —                                                    | Path to JSON file containing the `Profile[]` array. Takes precedence over `GONJA_PROFILES`.                                                        |
| `GONJA_PROFILES`            | —                                                    | Inline JSON `Profile[]` array when `GONJA_PROFILES_FILE` is unset.                                                                                 |
| `GONJA_ADMIN_USER`          | `admin`                                              | Standalone administrator username.                                                                                                                 |
| `GONJA_ADMIN_PASSWORD_FILE` | —                                                    | Path to file containing the administrator password (12–512 characters; trailing newline trimmed). Takes precedence over `GONJA_ADMIN_PASSWORD`.    |
| `GONJA_ADMIN_PASSWORD`      | —                                                    | Inline administrator password (12–512 characters) when `GONJA_ADMIN_PASSWORD_FILE` is unset.                                                       |
| `DATABASE_URL`              | —                                                    | PostgreSQL connection string (including TLS parameters such as `sslmode=require`). When set, PostgreSQL is used instead of SQLite.                 |
| `SQLITE_PATH`               | `data/gonja.sqlite` (`/data/gonja.sqlite` in Docker) | SQLite database file path used when `DATABASE_URL` is unset. Parent directory is created with mode `0700`.                                         |
| `HOST`                      | `127.0.0.1` (`0.0.0.0` in Docker)                    | Listen address for the HTTP server.                                                                                                                |
| `PORT`                      | `4311`                                               | Listen port for the HTTP server.                                                                                                                   |
| `GONJA_LOCAL`               | —                                                    | Set to `1` to opt into local test MinIO profiles (`http://127.0.0.1:19000`) when neither `GONJA_PROFILES_FILE` nor `GONJA_PROFILES` is configured. |

## Operational limits & reverse proxy checklist

- **Host and Origin validation**: the standalone server rejects requests whose `Host` does not match `GONJA_ORIGIN` and `POST` requests whose `Origin` does not match `GONJA_ORIGIN`. Ensure your reverse proxy preserves both headers.
- **Login throttling**: rate limits use the immediate peer socket IP; configure edge rate limiting when users share a reverse proxy.
- **Move semantics**: S3 has no atomic multi-key rename. Avoid concurrent writers during folder moves and bucket policy updates, and enable bucket versioning where recovery matters.
- **Multipart cleanup**: configure an S3 lifecycle rule to expire incomplete multipart uploads in addition to Gonja's cleanup view.
