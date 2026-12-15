# Gonja

Gonja is an S3 asset manager for embedding in a host admin or running as a standalone application. File bytes travel between the browser and the storage endpoint. The application handles authorization, signing, metadata, policy changes, audit and share redemption.

## Run locally

Use Node.js 24, pnpm 10.34.10 and Docker Compose. The QA stack builds a pinned MinIO source revision on first use. Allow a few minutes for the Go build.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm infra:up
pnpm workbench
```

Open [the workbench](http://127.0.0.1:4310) using the exact loopback origin. Use **Client API** to exercise the imperative picker, upload and URL methods. The role header is deliberately trusted only by this local QA server. Never expose it through a tunnel, reverse proxy or shared deployment.

To run the [standalone app](http://127.0.0.1:4311) against the same local buckets, set a password in the shell. The default username is `admin`.

```sh
export GONJA_LOCAL=1
read -rs GONJA_ADMIN_PASSWORD
export GONJA_ADMIN_PASSWORD
pnpm start
```

Enter at least 12 characters at the password prompt. To use a generated password from a file, set `GONJA_ADMIN_PASSWORD_FILE`. See [deployment and provider setup](docs/deployment.md) for Docker, PostgreSQL, AWS, ArvanCloud and custom endpoints.

## Embed

| Package | Responsibility |
| --- | --- |
| `@gonja/core` | Node S3 service, key validation, direct uploads, moves, policy revisions and shared DTOs |
| `@gonja/server` | Web Request and Response handler, scoped permissions, share lifecycle, audit, SQL adapters and host metadata hooks |
| `@gonja/ui` | Imperative client, isolated explorer and modal picker with English and Persian locales |
| `@gonja/react` | Thin React bindings over the same browser client and explorer |

Use a workspace dependency or package the libraries with pnpm. [Host integration](docs/embedding.md) covers the catch-all server route, session mapping, theme bridge, origin checks, and storage callbacks. The browser only needs the mounted route.

```ts
import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({ baseUrl: '/api/gonja', locale: 'en' })
const dispose = mountExplorer(document.querySelector<HTMLElement>('#assets')!, client)

async function insertImage() {
  const selection = await client.openPicker({ accept: 'image/*', multiple: false })
  if (!selection) return
  const [asset] = selection
  return { asset, preview: await client.resolveUrl(asset) }
}

async function upload(file: File, signal: AbortSignal) {
  return client.upload(file, percent => console.log(percent), { signal })
}

// Call dispose() when the host view unmounts.
```

Store the returned profile ID, bucket and key with the host record. Resolve a fresh URL on demand. A signed URL expires and a public URL is usable anonymously only when the provider or CDN allows it.

## Verify

```sh
pnpm exec playwright install chromium
pnpm test:all
pnpm infra:down
```

Keep the QA stack running and stop any manually started app processes before the browser suite. [QA instructions](docs/qa.md) describe the infrastructure, fixtures, test coverage and manual checks.
