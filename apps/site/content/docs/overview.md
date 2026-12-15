---
title: Overview
nav: Overview
description: Architecture, packages, and security boundaries of Gonja — the embeddable S3 asset manager.
---

# Overview

Gonja is an editor-agnostic S3 asset manager that you embed directly inside your own admin or run as a standalone Docker application. It connects to MinIO, ArvanCloud, AWS S3, and any S3-compatible object store while keeping file bytes off your application server.

## Packages

Gonja is split into four focused ESM packages with TypeScript declarations:

| Package         | Runtime             | Purpose                                                                                                                                    |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `@gonja/core`   | Node.js `>=22.13.0` | Multi-profile S3 registry, direct-upload presigning, verified moves, and bucket policy diffs. No web framework required.                   |
| `@gonja/server` | Node.js `>=22.13.0` | Web-standard `Request → Response` handler, scoped RBAC, audit logging, revocable shares, and PostgreSQL / SQLite / memory stores.          |
| `@gonja/ui`     | Browser (ESM)       | Shadow DOM explorer, modal picker, imperative browser client (`@gonja/ui/client`), and Payload CMS theme bridge (`@gonja/ui/payload.css`). |
| `@gonja/react`  | React `>=18`        | Client-only `<GonjaExplorer>`, `<GonjaPickerModal>`, `useGonjaPicker`, and `openGonjaPicker` wrappers with SSR-safe lazy loading.          |

## Request flow

Every authenticated action is a typed JSON `POST` to `{basePath}/{action}` (default `/api/gonja/{action}`). Only share redemption (`GET {shareBaseUrl}/{token}` and `GET {basePath}/s/{token}`) is anonymous.

1. Your host route resolves the current user from your existing session or cookie and returns a Gonja `Actor` with permissions and optional bucket/prefix allowlists.
2. `@gonja/server` validates the request body, enforces permissions, checks every source and destination path against the actor's scope, runs any custom `guard(context)`, and writes an audit record to the state store.
3. For uploads and downloads, `@gonja/core` signs short-lived SigV4 URLs locally. File bytes travel directly between the browser and S3 storage — zero bytes proxy through your server.
4. The browser receives only the actor descriptor, permitted bucket descriptors, and presign limits. Credentials and internal endpoints never leave the server.

> [!NOTE]
> Try the real `@gonja/ui` explorer and picker right in your browser on the [Live demo](/demo/) page, backed by an in-memory mock client.

## When to embed vs run standalone

- **Embed in your app** when you already have user authentication, roles, a Next.js or Payload CMS admin, or a rich-text editor that needs a media picker. Start with the [Quick start](/docs/quick-start/) or jump straight to [Next.js App Router](/docs/nextjs/) or [Payload CMS v3](/docs/payload/).
- **Run standalone** when you want a ready-made single-operator S3 console behind your reverse proxy with Docker, SQLite or PostgreSQL, and `/s/{token}` share links. See [Standalone deployment](/docs/deployment/).

## Core invariants

- **Never trust browser paths or profile IDs.** Both source and destination keys are validated and scope-checked on every operation, including every page of a folder move.
- **No accidental overwrites.** Uploads and moves reject collisions with `409 CONFLICT` unless `overwrite: true` is passed by an actor holding `object:mutate`.
- **Safe copy-verify-delete moves.** S3 has no atomic rename. Gonja copies, verifies the destination, and only then removes the source, reporting partial failures clearly.
- **Isolated UI.** Explorer and picker styles live inside Shadow DOM so host CSS cannot break Gonja and Gonja cannot leak into your admin.
