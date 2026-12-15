> Historical, non-binding design notes. See [Gonja contracts](./CONTRACTS.md) for the current implementation.

# Architectural, Security & Execution Notes (Suggested, Non-Binding)

> **Note to Agent:** This document outlines a vetted architecture and known S3/integration pitfalls. Treat it as a baseline—challenge, simplify, or replace any detail if you have a cleaner or more robust design.

---

## 1. Suggested Monorepo Structure (pnpm workspaces)

- `packages/core` — S3 client abstraction (AWS SDK v3), key sanitization, multipart orchestration, safe rename/move/folder-batch logic, policy preset & diff engine, share-link and audit interfaces (zero UI/framework deps).
- `packages/server` — Framework-agnostic HTTP router using Web Standard `Request`/`Response` (mounts cleanly in Next.js App Router, Payload Custom Endpoints, Hono, Express/Fastify via tiny adapter), pluggable `AuthContextResolver`, `PermissionGuard`, and `StateStore` (with built-in Drizzle/Postgres, SQLite, and In-Memory adapters).
- `packages/ui` — Core explorer UI, upload queue drawer, policy editor, share-link manager, and modal picker; scoped CSS + CSS custom properties (`--s3m-*`), Container Queries, Web Component export.
- `packages/react` — Thin React wrapper (`<S3Explorer />`, `<S3PickerModal />`, `useS3Manager()`) + theme bridge presets (including a Payload CMS v3 CSS-variable bridge).
- `packages/adapter-raasta` — Ready-to-use bridge exporting `createRaastaAssetAdapter(...)` matching `@raasta/editor`'s `AssetAdapter` (`upload`, `openPicker`, `resolvePreviewUrl`).
- `apps/standalone` — Standalone server + web UI + multi-stage Dockerfile for independent deployment.
- `apps/workbench` — Dedicated manual QA playground + Playwright E2E test target.

---

## 2. Seamless Host Integration Contract (No Iframes, Shared Auth & Theme)

To integrate cleanly into Payload CMS v3 (or any host app):

```ts
export type S3Permission =
  | "bucket:list"
  | "object:read"
  | "object:upload"
  | "object:mutate"
  | "object:delete"
  | "link:presign"
  | "link:share"
  | "policy:read"
  | "policy:write"
  | "audit:read";

export interface S3Actor {
  id: string;
  label?: string;
  permissions: S3Permission[];
  allowedPrefixes?: string[];
}

export interface S3ServerConfig {
  profiles: S3ProfileConfig[];
  resolveActor: (request: Request) => Promise<S3Actor null |>;
  store: S3StateStore;
  maxPresignTtlSeconds?: number;
  publicShareBaseUrl?: string;
}
```

- **Host Auth Delegation:** In Payload CMS, `resolveActor` inspects Payload's authenticated user and maps roles (`super_admin`, `asset_manager`, `editor`) to `S3Permission[]` and optional `allowedPrefixes`. No second login or token sync is needed.
- **Host Theme Inheritance:** `@s3kit/ui` reads semantic variables (`--s3m-bg`, `--s3m-surface`, `--s3m-border`, `--s3m-fg`, `--s3m-muted`, `--s3m-accent`, `--s3m-danger`, `--s3m-radius`, `--s3m-font-sans`, `--s3m-font-mono`). A small bridge CSS file maps host admin tokens (e.g., Payload's `--theme-bg`, `--theme-elevation-*`, `--theme-text`) directly to `--s3m-*`.
- **Two UI Modes:**
  - `mode="explorer"` — Full-featured workspace (sidebar buckets, breadcrumbs, grid/list view, upload queue, inspector drawer, policy modal, share-links table, audit log tab).
  - `mode="picker"` — Streamlined modal optimized for selecting/uploading assets into `@raasta/editor` or CMS fields (`accept` MIME filters, single/multi select, quick upload, returns normalized `AssetRef[]`).

---

## 3. S3 Engineering & Security Pitfalls Checklist

1. **Key Normalization & Path Traversal:** Reject `..`, null bytes, leading slashes where invalid, and control characters. Enforce `actor.allowedPrefixes` server-side on *every* operation (source AND destination on move/rename, and inside share-link resolution).
2. **Safe Rename & Move:**
   - Single object: check destination collision (prevent silent overwrite unless `overwrite: true` is explicitly passed), `CopyObject` (properly URL-encoding `CopySource` for Unicode/Persian filenames), verify via `HeadObject` (ETag/size match), then `DeleteObject`.
   - Virtual folder rename/move: enumerate via paginated `ListObjectsV2`, execute bounded-concurrency copy/verify/delete batches, report progress and any partial failures without losing data.
3. **Multipart Upload Hygiene:**
   - Use direct browser-to-S3 presigned part URLs (`CreateMultipartUpload` -> `UploadPart` presigned URLs -> `CompleteMultipartUpload`).
   - Support client cancellation (`AbortMultipartUpload`) and expose an admin action/tool to list and abort stale incomplete multipart uploads.
   - Include a bucket CORS verification/setup utility (MinIO/S3 require `ETag` in `ExposeHeaders` for browser multipart completion).
4. **Revocable Share Links:**
   - Native S3 presigned URLs cannot be revoked before expiry. Implement a `ShareLink` record (`token`, `profileId`, `bucket`, `key`, `expiresAt`, `maxDownloads`, `downloadCount`, `revokedAt`, `forceDownload`, `createdBy`).
   - Public hit to `/s/:token` validates status/quota atomically, increments count, logs access, and responds with `302` to a short-lived (e.g., 30–60s) presigned GET URL.
5. **Bucket & Prefix Policy Safety:**
   - Provide safe, structured presets (e.g., "Private Bucket", "Public Read on Prefix `/public/*`", "Full Public Read") alongside a raw JSON policy editor.
   - Validate JSON structure, render a clear before/after diff, and warn/guard against invalid policies or accidental public-write (`s3:PutObject` / `s3:DeleteObject` for `*`).
   - Gracefully handle S3 providers that restrict or differ in `GetBucketPolicy`/`PutBucketPolicy` support (surface clear provider errors instead of crashing).
6. **BiDi / Persian Filenames & Paths:**
   - Isolate bucket names, object keys, breadcrumb paths, MIME types, and generated URLs in LTR (`<bdi dir="ltr">` / `unicode-bidi: isolate`) even when the UI is in Persian RTL mode.
   - Correctly handle UTF-8 Persian filenames in `Content-Disposition` (`filename*=UTF-8''...`) and `CopySource` encoding.

---

## 4. Automated + Human QA Environment

### A. Local Infrastructure (`docker-compose.test.yml`)
- **MinIO** with an init container (`mc`) automatically creating:
  - `public-assets` bucket (with public-read prefix and browser CORS exposing `ETag`)
  - `private-vault` bucket (strictly private, CORS configured)
  - Sample nested folders and files (including Persian filenames, images, PDFs, and binary blobs).
- **PostgreSQL** for testing the Postgres `StateStore` (share links + audit logs).

### B. Automated Tests
1. **Unit Tests (Vitest):** Key sanitizer, prefix authorization guard, policy preset/diff generator, `Content-Disposition` UTF-8 encoding, Raasta adapter mapping.
2. **Real-MinIO Integration Tests (Vitest):** Full lifecycle against local MinIO—single & multipart upload (including abort), Unicode/Persian rename & move, collision guard, folder batch move, permanent vs. presigned vs. revocable share link (expiry + max-download enforcement + revocation), bucket policy read/write, and audit log verification.
3. **Browser E2E Tests (Playwright against `apps/workbench`):**
   - Upload file (small + simulated multipart threshold) with live progress bar.
   - Create virtual folder, rename, move file, batch-move folder, delete with confirmation.
   - Generate permanent link, presigned link, and revocable share link; open share link and verify download + post-revoke `410`/`404`.
   - Open Modal Picker via the embedded Raasta adapter harness and verify returned `AssetRef`.
   - Switch `fa` (RTL) / `en` (LTR), toggle narrow container (`380px`) vs. wide (`1280px`), and verify RBAC hides/blocks forbidden actions for `editor` vs. `super_admin`.

### C. Human QA Workbench (`apps/workbench`)
- **Host Simulation Bar:** Toggle between Standalone look, Payload-like Dark/Light theme bridge, and Custom Brand theme; switch `fa`/`en` locale and container width presets (`380px`, `768px`, `100%`).
- **Role / RBAC Switcher:** Switch live between `super_admin`, `asset_manager`, `editor` (prefix-scoped), and `viewer` to verify UI and server enforcement.
- **Raasta Bridge Tester:** A panel simulating `@raasta/editor` invoking `upload()` and `openPicker()` with live inspection of returned `AssetRef` objects and upload progress events.
- **Audit & Share-Link Inspector:** Real-time drawer showing generated audit events and active/revoked share links.

---

## 5. Sub-Agent Parallelization Strategy (Suggested)

1. **Lead Agent (Phase 0 — Scaffold, Infra & Contracts):**
   - Initialize monorepo, `docker-compose.test.yml` (MinIO + Postgres + init buckets/CORS), and lock TypeScript contracts in `packages/core` (`S3ProfileConfig`, `S3Actor`, `S3Permission`, `S3StateStore`, API DTOs, error codes).
2. **Parallel Sub-Agent Tracks (After Phase 0):**
   - **Sub-Agent A (Core S3 Engine):** AWS SDK v3 wrapper, key/prefix security guards, multipart upload & cleanup, safe single/batch Rename & Move, policy preset/diff engine, and real-MinIO integration tests.
   - **Sub-Agent B (Server & Storage):** Web-Standard HTTP router (`@s3kit/server`), RBAC enforcement middleware, revocable share-link redirect endpoint, audit logging, and Postgres/SQLite/Memory `StateStore` implementations.
   - **Sub-Agent C (UI, Theme Bridge & Raasta Adapter):** `@s3kit/ui` (Explorer + Modal Picker, upload queue, previewer, policy diff editor, share-link UI, Container Queries, `fa`/`en` i18n, BiDi path isolation), `@s3kit/react` (including Payload theme bridge), and `@s3kit/adapter-raasta`.
   - **Sub-Agent D (Standalone App, Workbench & Adversarial E2E):** `apps/standalone` + Dockerfile, `apps/workbench`, and Playwright E2E suite actively trying to break path traversal, prefix escapes, Persian filenames, multipart aborts, revocable-link limits, and narrow RTL layouts.
3. **Lead Agent (Integration & Hardening):**
   - Wire all packages, run full Vitest + real-MinIO integration + Playwright E2E suites, verify clean ESM/`.d.ts` exports and Docker build.