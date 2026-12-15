# Gonja

[![CI](https://github.com/ahmz1833/gonja/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmz1833/gonja/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@gonja/ui)](https://www.npmjs.com/package/@gonja/ui)
[![GitHub release](https://img.shields.io/github/v/release/ahmz1833/gonja)](https://github.com/ahmz1833/gonja/releases/latest)
[![GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue)](./LICENSE)

**Gonja is an S3 asset manager you can embed in an admin interface or run as a standalone app.** Users browse buckets, upload files and pick assets in English or Persian. Uploads and previews travel directly between the browser and storage. The server authorizes requests, signs URLs and records audit events.

[Visit Gonja](https://ahmz1833.github.io/gonja/) · [Try the live demo](https://ahmz1833.github.io/gonja/demo/) · [Install](./docs/INSTALL.md) · [Host integration](./docs/embedding.md) · [Standalone deployment](./docs/deployment.md) · [Changelog](./CHANGELOG.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/explorer-rtl-dark.png">
  <img src="./docs/media/explorer.png" alt="Gonja S3 asset explorer showing buckets, virtual folders, thumbnails and the live file preview inspector.">
</picture>

## What you can do

- **Find and pick assets.** Browse folders as tiles or rows, search the current directory and preview images, video, audio, text and PDFs. Open a filtered picker from a form or embed the full explorer.
- **Manage objects.** Upload with progress and cancellation, edit metadata and tags, and move files or folders. Gonja verifies copies before deleting sources. A folder move can partially succeed, so check the per-object failures before retrying.
- **Share files.** Choose a public URL for an already public object, a short-lived signed URL, or a revocable share with an expiry and download limit. SQLite and PostgreSQL adapters store shares and audit events.
- **Control access.** Map host sessions to permissions and constrain users to buckets and prefixes. Review a bucket policy diff before applying it.

## Architecture

File bytes move directly between the browser and S3-compatible storage over presigned URLs. The host server stays thin: it checks permissions, signs requests against `presignEndpoint` (for split-horizon Docker and Kubernetes networks), redeems `/s/{token}` shares and records audit events in its own PostgreSQL schema or SQLite file.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/architecture-dark.svg">
  <img src="./docs/media/architecture-light.svg" alt="Gonja architecture: browser UI talks JSON to the host server handler, server talks to PostgreSQL or SQLite and S3-compatible storage, while browser uploads go directly to storage via presigned URLs.">
</picture>

## In action

### Direct & multipart uploads

Small files upload with a single presigned `PUT`; larger files stream in parallel multipart chunks with live progress, cancellation and orphan-upload cleanup.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/media/explorer.png">
  <img src="./docs/media/upload.gif" width="840" alt="Uploading a 48 MB video and SVG directly to S3 with live multipart progress and completion.">
</picture>

### Revocable share links

Create public, presigned or revocable `/s/{token}` share links with expiry windows and download caps straight from the file inspector.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/media/explorer.png">
  <img src="./docs/media/share-link.gif" width="840" alt="Opening the Links tab for Brand guidelines.pdf and creating a revocable share link copied to the clipboard.">
</picture>

### Bilingual FA/EN, RTL/LTR & container-responsive layout

Switch between English (LTR) and Persian (RTL) in place via `client.setLocale()` without losing the open folder, selection or scroll position. Styles live in Shadow DOM and adapt with CSS Container Queries down to mobile drawers.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/media/narrow-rtl.png">
  <img src="./docs/media/locale-switch.gif" width="840" alt="Switching between English and Persian RTL in place and resizing the explorer into a tablet container.">
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/media/picker.png" alt="Modal asset picker rendered with the Payload CMS theme bridge and sharp corner radii.">
      <br><sub><b>Modal picker + host theme bridge.</b> Styled with <code>@gonja/ui/payload.css</code> and <code>--gonja-*</code> tokens.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/media/narrow-rtl.png" alt="Persian RTL explorer rendered inside a 380px container with a two-column file grid.">
      <br><sub><b>Narrow RTL container.</b> Container Queries reflow the toolbar and grid inside a 380px panel.</sub>
    </td>
  </tr>
</table>

## Quick start

From a checkout, use Node.js 24, pnpm 10.34.10 and Docker Compose. The local QA stack builds MinIO from a pinned source revision on first use and seeds disposable buckets.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm infra:up
pnpm workbench
```

Open [the workbench](http://127.0.0.1:4310) and choose **Client API** to try the picker, upload a file and resolve a preview URL. The workbench trusts a role header for local testing. Keep it on loopback.

To try the [standalone app](http://127.0.0.1:4311) with the same buckets, set a password of 12–512 characters and sign in as `admin`. In Bash, enter the password at the prompt.

```bash
read -rs -p 'Admin password: ' GONJA_ADMIN_PASSWORD
export GONJA_ADMIN_PASSWORD
GONJA_LOCAL=1 pnpm start
```

Stop the app processes and run `pnpm infra:down` when finished. For persistent storage, provider settings and Docker, see the [deployment guide](./docs/deployment.md).

## Embed in a host app

[Install the packages](./docs/INSTALL.md) and [mount the server handler](./docs/embedding.md) at `/api/gonja`. The host supplies storage profiles, a state store and a session resolver. Add `<div id="assets" style="height: 640px"></div>` to your view and mount the explorer from the browser bundle.

```ts
import { createClient, mountExplorer } from '@gonja/ui'

const client = createClient({ baseUrl: '/api/gonja', locale: 'en' })
const dispose = mountExplorer(document.getElementById('assets')!, client)

async function pickImage() {
  const selection = await client.openPicker({ accept: 'image/*', multiple: false })
  if (!selection?.length) return
  const [asset] = selection
  return { asset, preview: await client.resolveUrl(asset) }
}
```

Call `dispose()` when the view unmounts. Save the selected asset's `profileId`, `bucket` and `key` with the host record. Resolve a fresh preview when needed because signed URLs expire.

## Packages

| Package                              | Responsibility                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| [`@gonja/core`](./packages/core)     | S3 operations, validation, upload signing, policy revisions and shared types in `/contracts`           |
| [`@gonja/server`](./packages/server) | Request and Response handlers, authorization, audit, shares, metadata hooks, `/sqlite` and `/postgres` |
| [`@gonja/ui`](./packages/ui)         | Shadow DOM explorer, modal picker, browser `/client` and optional `/payload.css` theme bridge          |
| [`@gonja/react`](./packages/react)   | React 18+ explorer, modal and picker hook                                                              |

## Contributing and releases

Read the [contribution guide](./CONTRIBUTING.md), [engineering contracts](./docs/CONTRACTS.md) and [QA runbook](./docs/qa.md). Use [private security reporting](./SECURITY.md) for vulnerabilities. The [release guide](./docs/RELEASING.md) explains how the four packages are versioned and verified together.

## License

Gonja is distributed under the [GNU General Public License v3.0 only](./LICENSE) (`GPL-3.0-only`). See [NOTICE](./NOTICE) for the bundled PDF.js worker and fonts.
