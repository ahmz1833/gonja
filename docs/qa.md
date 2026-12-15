# QA runbook

Use the [root quick start](../README.md). The Compose project is named `gonja-qa`. Ports bind to loopback only.

| Service       | Endpoint                     | Notes                                                           |
| ------------- | ---------------------------- | --------------------------------------------------------------- |
| MinIO S3      | http://127.0.0.1:19000       | Path-style, region us-east-1                                    |
| MinIO console | http://127.0.0.1:19001       | Test user `gonja-local`, test secret `gonja-local-secret`       |
| PostgreSQL    | 127.0.0.1:15432              | User and database `gonja`, password `gonja-test`                |
| Workbench     | http://127.0.0.1:4310        | Real PostgreSQL shares and audit                                |
| Standalone    | http://127.0.0.1:4311        | SQLite by default; serves `/s/:token` and `/api/gonja/s/:token` |
| Site preview  | http://127.0.0.1:4320/gonja/ | Static landing, docs, and in-browser mock demo                  |

Running Compose directly starts the seed container. The `pnpm infra:up` shortcut runs the same seed script on the host. Reseeding resets the two local bucket policies and rewrites the known fixture keys. Use this only for disposable QA storage. MinIO exposes ETag through its server CORS configuration. The seed script verifies that a cross-origin read can see it. `pnpm infra:down` retains the named volumes.

## Automated checks

| Command                 | Scope                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm build`            | Package ESM, declarations, embedded styles, lazy PDF renderer, both app builds                  |
| `pnpm check`            | Type-check application and test code against built packages                                     |
| `pnpm test`             | Unit tests, policy and authorization guards, fault injection, SQLite persistence and login      |
| `pnpm test:integration` | Real MinIO and PostgreSQL, including concurrent access, copy verification and share quotas      |
| `pnpm test:e2e`         | Real Chromium with both built apps, MinIO and PostgreSQL                                        |
| `pnpm test:packages`    | Pack all libraries, check their ESM imports and compile an isolated TypeScript consumer via npm |
| `pnpm site:build`       | Build the landing page, live demo, and docs site (`SITE_BASE=/gonja/` by default)               |
| `pnpm site:test`        | Run Playwright smoke tests against the built site on port `4320` under `/gonja/`                |
| `pnpm lint`             | Verify Prettier formatting across the repository                                                |

Tests use local endpoints. No cloud accounts are required. Run `pnpm test:all` after changes so server tests use a fresh core build. The Playwright suite starts its own servers. Close manually running app processes first. Failed runs retain local screenshots and traces under `test-results`. Traces can contain active signed URLs and login test data.

## Manual checks

1. Open the workbench as Super admin. Verify the two buckets and browse Design and its nested Archive. Switch between tiles and rows, sort by size and search the current directory.
2. Preview an image, PDF, text, audio and video. Change a tag and metadata field on a disposable file. Refresh and inspect the saved values.
3. Upload a small file and a file larger than 6 MiB. Use the network panel to verify PUTs go to storage. Cancel a transfer, then inspect incomplete uploads.
4. Rename a test object and move it into a new folder. Place a colliding name under the destination before moving the folder. Check the failure list and confirm both copies of that name remain.
5. Use `public/Welcome.txt` for a public URL. Other objects in the same bucket are private by default. Try a signed attachment and a one-use share. Redeem the share twice. Revoke a second share, then check the audit and share records in Client API.
6. Review the bucket policy diff before applying a prefix change. Restore the `public/` preset when done. Verify an anonymous write grant cannot be applied.
7. Choose Editor to restrict access to `public/`. Viewer should not offer mutation controls. Switch theme, language and container width independently. Check mixed-direction filenames and keyboard access in the picker.
8. In Client API, filter by images, pick two files, inspect their returned keys and resolve a preview. Repeat with Escape and verify a null result. Use the separate upload button to exercise the same client without the explorer.
