# Changelog

## Unreleased

- Keep folder icons visible on hover, keyboard focus and selection. Folder checkboxes now sit beside the actions menu.

## [v0.1.1](https://github.com/ahmz1833/gonja/releases/tag/v0.1.1) — 2026-12-15

- Show an empty checkbox when nothing is selected. The picker now tracks partial and full selection in the current folder and preserves choices in other folders.
- Clear the previous folder’s files and details immediately on navigation. Search and refresh now remove hidden items from explorer selections.
- Keep every matching upload selected in the multi-file picker when several uploads finish together.
- Keep loaded files visible and offer a manual retry if infinite scroll fails to fetch the next page.
- Handle unfamiliar file extensions such as `.constructor` and `.__proto__` without crashing the explorer.

<details>
<summary>Commit history</summary>

### Fixes

- clear stale explorer actions and preserve concurrent picker uploads ([7b6a87c](https://github.com/ahmz1833/gonja/commit/7b6a87c85a267747d5be752dd17a5db2aaedcb11))
- reflect visible selection in list and picker checkboxes ([28ab415](https://github.com/ahmz1833/gonja/commit/28ab415103c46378369c2ce60401ef3f2bdc5d98))

[Full comparison](https://github.com/ahmz1833/gonja/compare/v0.1.0...v0.1.1)

</details>

## [v0.1.0](https://github.com/ahmz1833/gonja/releases/tag/v0.1.0) — 2026-12-15

- Run Gonja as a standalone S3 asset manager or embed the explorer and picker in an existing app with the browser client or React.
- Browse in English or Persian, preview files, upload directly to storage and move objects with copy verification.
- Scope access by bucket and prefix, review policy changes, and track revocable shares and audit events in SQLite or PostgreSQL.

<details>
<summary>Commit history</summary>

### Features

- switch live demo locales in place with client.setLocale ([d9feb0b](https://github.com/ahmz1833/gonja/commit/d9feb0bef6192276efecdf1d772b4ba95eb2e249))
- add landing page, live demo and documentation site ([b120f0d](https://github.com/ahmz1833/gonja/commit/b120f0d66321b5d9c481842a09f9a44fc1758322))
- update mounted explorers and pickers in place ([7bea189](https://github.com/ahmz1833/gonja/commit/7bea189c57fa0415213d61b2f1033591ce746b06))
- follow the client locale live and return SelectedAsset ([10b7c04](https://github.com/ahmz1833/gonja/commit/10b7c040187f229639ea11e3cf55de7bcbbabc2c))
- serve public shares at the root and preserve API links ([dee24c3](https://github.com/ahmz1833/gonja/commit/dee24c36eef31bfd462447d8347d964ca6de0716))
- expose separate share mounts and configurable share URLs ([5323590](https://github.com/ahmz1833/gonja/commit/532359004ad54a81c845affe627534bf4f08825a))
- isolate SQL stores and migrate safely on shared Postgres pools ([e9f5321](https://github.com/ahmz1833/gonja/commit/e9f5321293ab878dde49929c675a16a7995b9827))
- support a separate S3 endpoint for presigned URLs ([9f62404](https://github.com/ahmz1833/gonja/commit/9f62404c3cedb2bc38cf0bda16278ef82e0cf03c))
- add the QA workbench with host-embed and role simulation ([c417692](https://github.com/ahmz1833/gonja/commit/c41769219e4669c5172f8ecab8251224158bfac2))
- add the standalone app with password sign-in and SQL storage ([84b2e43](https://github.com/ahmz1833/gonja/commit/84b2e4330d08f16477e61b0298818c5378e86adb))
- add React bindings for the explorer and picker ([e9fcfa2](https://github.com/ahmz1833/gonja/commit/e9fcfa2e10352cedd3c41fc003981d5c3924869c))
- add the bilingual explorer, modal picker and browser client ([d431242](https://github.com/ahmz1833/gonja/commit/d431242b6a0e018d36333561c02c17f001556321))
- add web-standard handlers with scoped access, audit and revocable shares ([fb818d0](https://github.com/ahmz1833/gonja/commit/fb818d0f49c1827cb4d410358500fee1b09467b1))
- add the S3 storage service with direct uploads, safe moves and policies ([c56c0de](https://github.com/ahmz1833/gonja/commit/c56c0def712d977d24388648c60b5f12d2c76c0b))

### Fixes

- wrap mobile hero caption text and default preview base path ([1267920](https://github.com/ahmz1833/gonja/commit/126792053e9f56126354228cff25e5240cedde8f))
- keep file size metadata on a single line in cards and tables ([1c9385c](https://github.com/ahmz1833/gonja/commit/1c9385cf09e7fc9d87fb977eb177782b7a815a48))
- keep drawers still while the direction flips and wrap the narrow picker footer ([66be151](https://github.com/ahmz1833/gonja/commit/66be151e50412574bd7bdf3e48ce7d99b306168c))
- switch languages in place with client.setLocale ([1bb18be](https://github.com/ahmz1833/gonja/commit/1bb18be4f911c4bb4eb2b98238d6e510329980ee))
- derive every corner radius from the host radius tokens ([1b47f68](https://github.com/ahmz1833/gonja/commit/1b47f68aa6ce840c1558399bcecd0b91c3108545))

### Other changes

- add Playwright smoke tests under non-root base path ([1ebc715](https://github.com/ahmz1833/gonja/commit/1ebc7158452914901b7b05eba5d316ef4c401801))
- add GitHub Pages deployment workflow ([98dd788](https://github.com/ahmz1833/gonja/commit/98dd788396966d2615db41b80edf61c5e3fb31cf))
- update embedding, deployment and QA guides for v0.1.0 ([8d48b29](https://github.com/ahmz1833/gonja/commit/8d48b29fc31ad3108dc0a533feec17a4f25c2e9b))
- add explorer screenshots, workflow GIFs and architecture diagrams ([d13db47](https://github.com/ahmz1833/gonja/commit/d13db477665cc8e5a11c7529cfbbf7135e971014))
- add reproducible README media and diagram generators ([6693726](https://github.com/ahmz1833/gonja/commit/6693726a3d79e599db40f4ef1050a6e7a9f91503))
- verify in-place locale switching, scroll retention and square radii ([558a823](https://github.com/ahmz1833/gonja/commit/558a82301a4de41c0e17854b27ee7b325b37f89b))
- exercise the built client so type checks skip Preact sources ([379ab8f](https://github.com/ahmz1833/gonja/commit/379ab8f3b07124ea7d947be1336b3972dbe73601))
- import and server-render the built UI packages with no DOM globals ([6c5ce20](https://github.com/ahmz1833/gonja/commit/6c5ce203fd4628ef60fceffda6039ebf01b122a3))
- exclude the private docs site from the container context ([72bc671](https://github.com/ahmz1833/gonja/commit/72bc6719b00f009c482de9266b523beff7039206))
- document the first npm release, trusted publishing and recovery ([d5d2c42](https://github.com/ahmz1833/gonja/commit/d5d2c42a53c8404a152aef1e163335bead4d8cf2))
- introduce Gonja, local QA and private security reporting ([044a08d](https://github.com/ahmz1833/gonja/commit/044a08dc2a5a8fe51d07633342d7c6e3d77fcf18))
- move the contracts and historical design notes into docs ([2c5fd4f](https://github.com/ahmz1833/gonja/commit/2c5fd4f840f83c15bab9e2595d1c0d5939f61f54))
- explain package installation and usage for hosts and standalone deployments ([f6b4f1c](https://github.com/ahmz1833/gonja/commit/f6b4f1c1856f43118e527838b7dfb6b7101d4a31))
- verify packages and QA services before gated GitHub, npm and GHCR releases ([355bb53](https://github.com/ahmz1833/gonja/commit/355bb5362327130dc01b259b724745011b27d820))
- exercise tarball exports and the v0.1.0 consumer API ([4b0118d](https://github.com/ahmz1833/gonja/commit/4b0118d4f88266686aedb2e60bfbdcb82dc2758f))
- plan lockstep versions and verify release assets and npm retries ([2178583](https://github.com/ahmz1833/gonja/commit/21785831bc24c29f6b86d0add2c791a795b0a831))
- prepare four ESM packages and standalone notices for distribution ([f8e8122](https://github.com/ahmz1833/gonja/commit/f8e8122962af877229ba255c61196ba674e833f1))
- verify SQL isolation, startup concurrency and pool ownership ([7bdb823](https://github.com/ahmz1833/gonja/commit/7bdb823cfe87c2068beaed945fe6189d52661f7a))
- license Gonja under GPL-3.0-only ([2ac5fbf](https://github.com/ahmz1833/gonja/commit/2ac5fbfd4e2cb9ceef88641e94f3dc9b86c0a76b))
- verify builds, tests and the standalone image ([342830c](https://github.com/ahmz1833/gonja/commit/342830c0be1a7e1b25e38c07d6f53fcf402b40ec))
- document embedding, deployment and QA ([06a6217](https://github.com/ahmz1833/gonja/commit/06a621797405894698c4945477bf490bb92985cc))
- add MinIO and PostgreSQL QA stack with integration and browser suites ([97f7efc](https://github.com/ahmz1833/gonja/commit/97f7efcec3ffe0385897d1b4f604960922f4d72a))
- set up the pnpm workspace and TypeScript tooling ([30ae8d6](https://github.com/ahmz1833/gonja/commit/30ae8d6cf69c28a877997fd11e503f494f5087b5))

</details>
