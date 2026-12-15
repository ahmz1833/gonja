---
title: PostgreSQL & SQLite
nav: PostgreSQL & SQLite
description: Persist shares and audit logs in PostgreSQL (with schema isolation and shared pg.Pool) or built-in SQLite.
---

# PostgreSQL & SQLite

Gonja stores two things in its `StateStore`: revocable share grants and audit events. Object contents, metadata, and tags remain in S3.

## PostgreSQL (`@gonja/server/postgres`)

Use `createPostgresStore` for production and multi-replica deployments. It accepts a connection string, a `pg.PoolConfig`, or an existing `pg.Pool` (any duck-typed `PgPoolLike` with `{ query, connect }`).

```ts title="lib/gonja-store.ts"
import { Pool } from 'pg'
import { createPostgresStore } from '@gonja/server/postgres'

// Option 1: Dedicated schema with a connection string
const store = await createPostgresStore(process.env.DATABASE_URL!, {
  schema: 'gonja',
  tablePrefix: 'gonja_', // default -> "gonja"."gonja_shares" & "gonja"."gonja_audit"
})

// Option 2: Reuse your application's existing pg.Pool
const hostPool = new Pool({ connectionString: process.env.DATABASE_URL })
const sharedStore = await createPostgresStore(hostPool, {
  schema: 'gonja',
})
```

### Options

| Option        | Default                                     | Behavior                                                                                                                |
| ------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `schema`      | `undefined` (uses connection `search_path`) | Runs `CREATE SCHEMA IF NOT EXISTS "<schema>"` and schema-qualifies all tables and indexes.                              |
| `tablePrefix` | `'gonja_'`                                  | Prefixes table and index names: `${prefix}shares`, `${prefix}audit`, `${prefix}shares_recent`, `${prefix}audit_recent`. |

Both `schema` and `tablePrefix` are validated against `^[a-z_][a-z0-9_]{0,40}$` and double-quoted in generated SQL.

### Pool ownership and `close()`

`createPostgresStore` returns a `GonjaStateStore` (`StateStore & { close(): Promise<void> }`):

- If you pass a connection string or `PoolConfig`, Gonja creates the `pg.Pool` and `store.close()` calls `pool.end()`.
- If you pass an existing `pg.Pool` / `PgPoolLike`, Gonja never ends your pool when `store.close()` is called.

### Concurrent startup migrations

On startup, `createPostgresStore` checks out a single client, begins a transaction, acquires `pg_advisory_xact_lock(hashtext('gonja:migrate'))`, and executes the idempotent DDL statements before committing. Multiple replicas starting simultaneously cannot race on schema creation.

### Sharing a database with Drizzle or Payload CMS

When sharing one PostgreSQL database with Drizzle ORM (including Payload CMS v3), isolate Gonja inside `schema: 'gonja'` and configure Drizzle to manage only `public`:

```ts title="drizzle.config.ts"
export default {
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  schemaFilter: ['public'],
  dbCredentials: { url: process.env.DATABASE_URL! },
}
```

> [!WARNING]
> Without `schemaFilter: ['public']`, Drizzle migrations and `drizzle-kit push` may treat Gonja's tables as unmanaged schema drift and propose dropping them.

## SQLite (`@gonja/server/sqlite`)

For single-replica deployments or local development, `createSqliteStore` uses Node's built-in `node:sqlite` (`DatabaseSync`, unflagged since Node 22.13.0) with no native C++ compilation step.

```ts title="lib/gonja-store.ts"
import { createSqliteStore } from '@gonja/server/sqlite'

const store = await createSqliteStore('data/gonja.sqlite', {
  tablePrefix: 'gonja_', // optional, default 'gonja_'
})
```

SQLite automatically enables `PRAGMA busy_timeout=5000` and `PRAGMA journal_mode=WAL`, and creates the tables and indexes on first open. Call `await store.close()` on process shutdown.

## Memory store (`@gonja/server`)

`createMemoryStore()` is synchronous and stores shares and audit rows in memory. Use it for automated tests and disposable prototypes.

## Secondary metadata index (`withMetadataStore`)

Object headers and tags live in S3. If you want fast full-text search or relational queries across a large catalog, wrap `createStorage(profiles)` with `withMetadataStore` and pass it as the handler's `storage` option:

```ts title="lib/gonja.ts"
import { createStorage } from '@gonja/core'
import { createHandler, withMetadataStore } from '@gonja/server'

const storage = withMetadataStore(
  createStorage(profiles),
  {
    async apply(changes) {
      await hostIndex.applyBatch(changes)
    },
  },
  (error, changes) => {
    retryQueue.enqueue(changes, error)
  },
)

export const gonja = createHandler({ profiles, storage, store, resolveActor })
```

> [!NOTE]
> Make `apply(changes)` idempotent (`stat`, `edit`, and `finishMultipart` can repeat an `upsert`). A failure in the metadata callback never rolls back a committed S3 operation — S3 remains authoritative.

## Database security and backups

The shares table contains usable bearer tokens. Grant the database user least-privilege access to the Gonja schema, include it in encrypted database backups, and keep database logs free of raw query parameters.
