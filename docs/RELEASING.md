# Releasing Gonja

The [Release workflow](https://github.com/ahmz1833/gonja/actions/workflows/release.yml) versions the four public packages together. It runs only by manual dispatch from `main`. A merge runs CI. Publishing to npm and the GitHub Container Registry (GHCR) are independent options.

## Preview and release

After the intended changes have merged, use a clean checkout, Node.js 24, pnpm 10.34.10 and an authenticated GitHub CLI.

```sh
git switch main
git pull --ff-only --tags
pnpm release:plan
```

Check the proposed version and notes. When ready, run `pnpm release` to dispatch against **remote main** or use **Actions → Release → Run workflow** on main. Inspect the workflow results, GitHub assets and any enabled registry jobs. A skipped registry job publishes nothing. Pull again to get the release commit.

## Version policy

Before the first stable tag, the planner uses the checked-in version **0.1.0** and the whole history, regardless of the bump input. After that it requires all public versions to match the highest reachable stable `vX.Y.Z` tag. An empty range produces no release.

| Commit signal                                                                      | Increment | Example from 0.1.0 |
| ---------------------------------------------------------------------------------- | --------- | ------------------ |
| Fix, maintenance or unclassified change                                            | Patch     | 0.1.1              |
| `feat:` or `feat(scope):`                                                          | Minor     | 0.2.0              |
| Conventional header with `!`, or a `BREAKING CHANGE:` or `BREAKING-CHANGE:` footer | Major     | 1.0.0              |

The largest increment wins. Check squash titles, commit bodies and GitHub merge titles before release. For a deliberate override, preview with `pnpm release:plan --bump=minor` and dispatch with `gh workflow run release.yml --ref main -f bump=minor`. Choices are `auto`, `patch`, `minor` and `major`.

## Workflow

1. Run [CI](../.github/workflows/ci.yml) with read-only repository permissions, including Node 22 and 24 tests, MinIO and PostgreSQL integration, Chromium, package verification, the standalone image build and site checks.
2. Update public versions and move the highlights under `## Unreleased` into a dated changelog section. Include grouped commit links and, after the first release, a comparison link.
3. Build from the frozen lockfile and pack with pnpm. Verify the compiled files, notices, identity and exact dependency versions. Create four tarballs, a ZIP containing the packages and installation guide, and `SHA256SUMS`.
4. Push the release commit and annotated tag atomically, upload assets to a draft GitHub release, then mark it public.
5. Deploy GitHub Pages from the new tag. The site reads its displayed version from the core package and links to the corresponding release.
6. When enabled, the `npm` job checks the downloaded checksum file against the release job's digest, verifies the tarballs and checks every version against the public registry. It publishes core, server, UI and React in that order with lifecycle scripts disabled. It waits up to 15 minutes for registry propagation, downloads every public tarball and checks its SHA-512 digest against the release archive. A retry verifies existing packages without publishing them again.
7. When enabled, the GHCR job builds the tagged standalone Dockerfile and pushes `ghcr.io/ahmz1833/gonja:X.Y.Z` and `ghcr.io/ahmz1833/gonja:latest` with [provenance and an SBOM](https://docs.docker.com/build/ci/github-actions/attestations/).

## First release and repository setup

- Allow GitHub Actions to push the release commit to main and create tags and releases. Check branch and tag rules before dispatch. Enable private vulnerability reporting for the security form.
- Set **Settings → Pages → Source** to **GitHub Actions**. The Pages workflow runs on pushes to main and is also called explicitly after a release. It uses the `github-pages` environment.
- For container publication, allow the workflow to write packages and set the repository variable `GHCR_PUBLISH_ENABLED=true`. Check the package's repository access and visibility after the first push.
- Confirm ownership of the `@gonja` npm scope. Leave `NPM_PUBLISH_ENABLED` unset or false until every package has a trusted publisher. Keep registry tokens out of the workflow.

[npm trust requires an existing package](https://docs.npmjs.com/cli/v11/commands/npm-trust/). For the first release, publish the GitHub release first. An authorized npm maintainer with two-factor authentication can then bootstrap the names from its verified tarballs. From a trusted checkout, download and inspect the release on Linux.

```sh
version=0.1.0
assets="$(mktemp -d)"
gh release download "v$version" --repo ahmz1833/gonja --dir "$assets"
(cd "$assets" && sha256sum --check --strict SHA256SUMS)
node scripts/publish-npm.mjs "$version" "$assets"
```

The script defaults to dry runs. Check the asset list and integrity results before proceeding. For each missing package in dependency order (`core`, `server`, `ui`, `react`), substitute its name for `NAME` and run `npm publish "$assets/gonja-NAME-$version.tgz" --access public --ignore-scripts --provenance=false`. The local bootstrap has no GitHub OIDC identity. Repeat the dry run to confirm npm serves the same bytes.

## Enable npm trusted publishing

Create the GitHub environment `npm` and restrict it to main. In npm, configure [trusted publishing](https://docs.npmjs.com/trusted-publishers/) on each package for GitHub Actions, owner `ahmz1833`, repository `gonja`, workflow filename `release.yml` and environment `npm`. Allow direct publication. Set the **repository variable** `NPM_PUBLISH_ENABLED=true` when all four are ready. Check for expiring trust configurations before the first automated release.

The job runs on a GitHub-hosted runner with `contents: read` and `id-token: write`. It uses OIDC and npm provenance. No installation or build runs in the npm job.

## Verification and recovery

For a local rehearsal, run `pnpm release:test`, then [build and bundle](./INSTALL.md#build-from-source) and run `pnpm test:packages`. Inspect `dist/release/`. The planner and local checks make no remote changes.

- If main advanced before the push, review the new commits and dispatch again.
- If the tag was pushed but an upload failed, rerun the failed job in the original workflow run. The script checks the tag parent, release message and manifest versions. It preserves already published assets.
- If npm failed, check the exact trust settings, publication permission and environment. Rerun that job in the original run. It skips identical versions and stops on an integrity conflict. A fresh dispatch may find no changes or calculate a different version.
- If the image failed, check GHCR write access and rerun that job. Check for newer releases before replacing the `latest` tag.
- Keep published tags and versions immutable. Correct a published defect in a follow-up release.
