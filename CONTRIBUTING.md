# Contributing to Gonja

Read the [engineering contracts](./docs/CONTRACTS.md) for the boundaries between storage, authorization and the browser. Report vulnerabilities through the [security policy](./SECURITY.md).

## Setup

Use Node.js 24 and pnpm 10.34.10. CI also tests the libraries on Node.js 22. Use Docker with Compose for integration and browser tests. The release tests use Git, Bash and tar.

```sh
git clone https://github.com/ahmz1833/gonja.git
cd gonja
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
```

Workspace imports resolve to compiled packages. Rebuild after changing package sources so dependent tests and apps see the new output.

## Local QA

```sh
pnpm infra:up
pnpm exec playwright install chromium
pnpm test:integration
pnpm test:e2e
pnpm infra:down
```

Compose builds MinIO from source and starts it on `127.0.0.1:19000` alongside PostgreSQL on `127.0.0.1:15432`. The seed script replaces fixture keys and resets policies in two disposable buckets. Keep the QA credentials and services local. Stopping the stack retains the named volumes.

For manual checks, run `pnpm workbench` with the stack up and open [the workbench](http://127.0.0.1:4310). Stop manual servers on ports 4310 and 4311 before Playwright starts. The [QA runbook](./docs/qa.md) covers fixtures, roles and provider checks. Traces and screenshots can contain usable URLs and credentials.

## Common scripts

| Command                                   | Purpose                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm build:packages`                     | Rebuild ESM, declarations, UI assets and notices                                        |
| `pnpm build`                              | Build packages, standalone and workbench                                                |
| `pnpm check` or `pnpm typecheck`          | Check apps, scripts and tests against the built packages                                |
| `pnpm lint` / `pnpm format`               | Check or apply Prettier formatting                                                      |
| `pnpm test`                               | Run unit tests                                                                          |
| `pnpm test:all`                           | Build, type-check and run unit, integration and browser suites with QA services running |
| `pnpm test:packages`                      | Pack all libraries and compile an isolated npm consumer                                 |
| `pnpm site:build` / `pnpm site:test`      | Build the documentation site and run smoke tests                                        |
| `pnpm release:test` / `pnpm release:plan` | Test the release scripts or preview a version and notes                                 |

## Code rules

- Use strict TypeScript, ES modules and explicit type imports. Keep Node-only dependencies out of browser entry points. Importing the UI and React packages must work without DOM globals.
- Write code, comments and documentation in English. Keep English and Persian translations in sync. Check both directions for UI changes.
- Keep comments short and explain the reason for non-obvious behavior. Preserve Shadow DOM isolation and the host's theme variables.
- Treat all browser input as untrusted. Verify permissions and resource scopes on the server. Use disposable test data and redact sensitive URLs and secrets.
- Include a regression test for fixes. Run the relevant suites above and describe the results in your pull request.

## Commits and pull requests

Use a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) title such as `fix(ui): preserve the selected folder` or `feat(server): accept an existing pool`. Mark incompatible changes with `!` or a `BREAKING CHANGE:` footer and explain the migration. Check the final squash title because the release planner reads Git history.

Put user-facing highlights under `## Unreleased` in [CHANGELOG.md](./CHANGELOG.md). Leave package versions and tags to the [release workflow](./docs/RELEASING.md).
