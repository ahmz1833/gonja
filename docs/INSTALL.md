# Install Gonja

Use Node.js 22.13.0 or newer for the libraries and Node.js 24 for the standalone app and workbench. Gonja ships ES modules and TypeScript declarations. Use an ESM bundler for the browser.

## Choose packages

Once the release is available on npm, install each package your code imports. Keep all direct Gonja dependencies on the same version.

| Use case                           | npm                                  | pnpm                              |
| ---------------------------------- | ------------------------------------ | --------------------------------- |
| S3 operations in a Node service    | `npm install @gonja/core`            | `pnpm add @gonja/core`            |
| Host route, permissions and state  | `npm install @gonja/server`          | `pnpm add @gonja/server`          |
| Explorer, picker or browser client | `npm install @gonja/ui`              | `pnpm add @gonja/ui`              |
| React and React DOM 18+            | `npm install @gonja/react @gonja/ui` | `pnpm add @gonja/react @gonja/ui` |

For an embedded app, install the server package on the host and UI packages in the browser project. The [embedding guide](https://github.com/ahmz1833/gonja/blob/main/docs/embedding.md) covers authentication, routes, storage profiles and browser setup. The server includes SQLite and PostgreSQL adapters. Add `pg` as a direct dependency if you create your own pool.

## Install compiled release archives

Download `gonja-vX.Y.Z.zip` and `SHA256SUMS` from the same [GitHub release](https://github.com/ahmz1833/gonja/releases). GitHub's automatic source archives require a build. In an empty directory next to your app, verify the ZIP and then its contents. Replace the example version as needed.

```sh
version=0.1.0
grep -F "  gonja-v$version.zip" SHA256SUMS | sha256sum -c -
unzip "gonja-v$version.zip"
(cd gonja-packages && sha256sum -c SHA256SUMS)
```

On macOS, substitute `shasum -a 256 -c` for `sha256sum -c`. Install the tarballs together so the package manager can resolve internal versions locally. For example, if you extracted the ZIP in `../release`, run this in a React app with the server in the same project.

```sh
npm install ../release/gonja-packages/*.tgz
```

A server-only app needs just the core and server archives. A browser app needs core and UI, plus React bindings if used. Keep the files accessible to anyone installing from your lockfile. When migrating to npm, replace the local paths with matching versions and regenerate the lockfile.

## Build from source

From a checkout with Node.js 24 and pnpm 10.34.10, run the following commands. On Linux the bundler uses Bash, tar, jq, zip and GNU coreutils.

```sh
pnpm install --frozen-lockfile
pnpm build
bash scripts/bundle-release.sh "$(node -p 'require("./packages/core/package.json").version')"
```

The compiled tarballs, ZIP and checksums are in `dist/release/`. Each package includes the license and notices. Source code for each release is available at the matching Git tag.

## Run the standalone app

The standalone app ships separately from the npm packages. Build the container from the repository root with `docker build -f apps/standalone/Dockerfile -t gonja:local .`. Follow the [deployment guide](https://github.com/ahmz1833/gonja/blob/main/docs/deployment.md) for credentials, database persistence, CORS and HTTPS. For disposable local storage, see the [QA runbook](https://github.com/ahmz1833/gonja/blob/main/docs/qa.md).
