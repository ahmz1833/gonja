import { Pool, type PoolConfig } from 'pg'
import { openStore, sqlLayout, type GonjaStateStore, type Row, type Value } from './sql.js'

export type { GonjaStateStore } from './sql.js'

export interface PgPoolLike {
  query<R extends Record<string, unknown>>(sql: string, args?: Value[]): Promise<{ rows: R[] }>
  connect(): Promise<{
    query(sql: string): Promise<unknown>
    release(discard?: boolean): void
  }>
}

export type PostgresConnection = string | PoolConfig | PgPoolLike

export interface PostgresStoreOptions {
  schema?: string
  tablePrefix?: string
}

function isPool(connection: PostgresConnection): connection is PgPoolLike {
  return (
    typeof connection === 'object' &&
    'query' in connection &&
    typeof connection.query === 'function' &&
    'connect' in connection &&
    typeof connection.connect === 'function'
  )
}

async function migrate(pool: PgPoolLike, ddl: string[]) {
  const client = await pool.connect()
  let discard = false
  try {
    await client.query('BEGIN')
    await client.query("SELECT pg_advisory_xact_lock(hashtext('gonja:migrate'))")
    for (const statement of ddl) await client.query(statement)
    await client.query('COMMIT')
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      discard = true
    }
    throw error
  } finally {
    client.release(discard)
  }
}

export async function createPostgresStore(
  connection: PostgresConnection,
  options: PostgresStoreOptions = {},
): Promise<GonjaStateStore> {
  const tables = sqlLayout(options.tablePrefix, options.schema)
  let owned: Pool | undefined
  if (!isPool(connection)) {
    owned = new Pool(typeof connection === 'string' ? { connectionString: connection } : connection)
    owned.on('error', (error) => console.error('Gonja idle database connection failed', error.name))
    connection = owned
  }
  const pool: PgPoolLike = connection
  async function close() {
    await owned?.end()
  }
  try {
    await migrate(pool, tables.ddl)
  } catch (error) {
    await close()
    throw error
  }
  return openStore(
    {
      async query(sql, args = []) {
        let index = 0
        const result = await pool.query<Row>(
          sql.replaceAll('?', () => '$' + ++index),
          args,
        )
        return result.rows
      },
      close,
    },
    tables,
  )
}
