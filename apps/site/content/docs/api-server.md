---
title: '@gonja/server'
nav: '@gonja/server'
description: API reference for @gonja/server, @gonja/server/postgres, and @gonja/server/sqlite — handlers, shares, stores, and metadata mirroring.
---

# `@gonja/server`

`@gonja/server` exposes Web-standard `Request → Response` handlers, scoped RBAC enforcement, audit logging, revocable share redemption, and pluggable state stores. Requires Node.js `>=22.13.0`.

## Entry points

| Import path              | Exports                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@gonja/server`          | `createHandler`, `createShareHandler`, `createMemoryStore`, `withMetadataStore`, types `GonjaHandler`, `ServerConfig`, `AuthContextResolver`, `PermissionGuard`, `GuardContext`, `MetadataChange`, `MetadataStore`. |
| `@gonja/server/postgres` | `createPostgresStore`, types `PostgresConnection`, `PostgresStoreOptions`, `PgPoolLike`, `GonjaStateStore`.                                                                                                         |
| `@gonja/server/sqlite`   | `createSqliteStore`, types `SqliteStoreOptions`, `GonjaStateStore`.                                                                                                                                                 |

## `createHandler(config)`

```ts
export interface ServerConfig {
  profiles: Profile[]
  store: StateStore
  resolveActor: AuthContextResolver
  guard?: PermissionGuard
  resolveShareCreator?: (actorId: string) => Promise<Actor | null>
  basePath?: string // default '/api/gonja'
  shareBaseUrl?: string // absolute HTTP(S) URL or root-relative path; default `${basePath}/s`
  maxPresignTtlSeconds?: number // default 3600, max 604800 (7 days)
  maxShareTtlSeconds?: number // default 31536000 (365 days)
  maxBodyBytes?: number // default 1048576 (1 MiB)
  storage?: StorageService // optional custom or wrapped storage service
  onError?: (error: unknown) => void | Promise<void>
}

export type GonjaHandler = ((request: Request, context?: unknown) => Promise<Response>) & {
  redeemShare(request: Request, token: string): Promise<Response>
}

export function createHandler(config: ServerConfig): GonjaHandler
```

- Routes `POST {basePath}/{action}` for all actions in `Api`.
- Continues serving `GET {basePath}/s/{token}` for compatibility even when `shareBaseUrl` is customized.
- Accepts Next.js `NextRequest` and ignores the optional second route-handler `context` argument.
- Returns JSON outputs directly (`null` for void actions) and `{ error: { code, message } }` on errors, with security headers (`Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, nofollow`).

## `createShareHandler(source)`

```ts
type Params = { token?: string | string[] }

export function createShareHandler(
  source: GonjaHandler | ServerConfig,
): (request: Request, context?: { params?: Params | Promise<Params> }) => Promise<Response>
```

Mounts anonymous share redemption at any clean path such as `/s/[token]`:

- Enforces `GET` only (`405 Method Not Allowed` with `Allow: GET` otherwise).
- Reads the share token from `context.params.token` (awaiting `context.params` if it is a `Promise`) or falls back to the final non-empty URL path segment.
- Delegates to `handler.redeemShare(request, token)`.

## `createPostgresStore(connection, options?)`

```ts
export interface PgPoolLike {
  query<R extends Record<string, unknown>>(sql: string, args?: Value[]): Promise<{ rows: R[] }>
  connect(): Promise<{
    query(sql: string): Promise<unknown>
    release(discard?: boolean): void
  }>
}

export type PostgresConnection = string | PoolConfig | PgPoolLike

export interface PostgresStoreOptions {
  schema?: string // e.g. 'gonja'; CREATE SCHEMA IF NOT EXISTS + schema-qualified tables
  tablePrefix?: string // default 'gonja_' -> `${prefix}shares`, `${prefix}audit`
}

export type GonjaStateStore = StateStore & { close(): Promise<void> }

export function createPostgresStore(
  connection: PostgresConnection,
  options?: PostgresStoreOptions,
): Promise<GonjaStateStore>
```

- Validates `schema` and `tablePrefix` against `/^[a-z_][a-z0-9_]{0,40}$/` and double-quotes identifiers.
- Runs migrations inside a transaction guarded by `pg_advisory_xact_lock(hashtext('gonja:migrate'))`.
- `close()` ends the pool only if Gonja created it; a passed `pg.Pool` / `PgPoolLike` is never ended.

## `createSqliteStore(filename, options?)`

```ts
export interface SqliteStoreOptions {
  tablePrefix?: string // default 'gonja_'
}

export function createSqliteStore(
  filename: string,
  options?: SqliteStoreOptions,
): Promise<GonjaStateStore>
```

Uses Node's built-in `node:sqlite` (`DatabaseSync`), enables `WAL` mode and `busy_timeout=5000`, and creates `${tablePrefix}shares` and `${tablePrefix}audit` on open.

## `createMemoryStore()`

```ts
export function createMemoryStore(): StateStore
```

Synchronous in-memory `StateStore` for unit tests and ephemeral environments.

## `withMetadataStore(storage, index, onError)`

```ts
export type MetadataChange =
  | { type: 'upsert'; asset: Asset | Details }
  | { type: 'remove' | 'folder'; target: Target }
  | { type: 'move'; source: Target; destination: Target }

export interface MetadataStore {
  apply(changes: readonly MetadataChange[]): Promise<void>
}

export function withMetadataStore(
  storage: StorageService,
  index: MetadataStore,
  onError: (error: unknown, changes: readonly MetadataChange[]) => void | Promise<void>,
): StorageService
```

Wraps a `StorageService` to mirror successful mutations (`stat`, `edit`, `finishMultipart`, `folder`, `remove`, `move`, `moveFolder`) into a host database or search index. Errors thrown by `index.apply` are passed to `onError` and do not roll back the S3 change.

## Authorization types

```ts
export type AuthContextResolver = (request: Request) => Promise<Actor | null>

export type GuardContext = { request: Request } & (
  | (Operation & { actor: Actor; share?: Share })
  | { action: 'accessShare'; input: Target; actor: Actor | null; share: Share }
)

export type PermissionGuard = (context: GuardContext) => boolean | Promise<boolean>
```
