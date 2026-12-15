import { DatabaseSync } from 'node:sqlite'
import { openStore, sqlLayout, type GonjaStateStore } from './sql.js'

export type { GonjaStateStore } from './sql.js'

export interface SqliteStoreOptions {
  tablePrefix?: string
}

export async function createSqliteStore(
  filename: string,
  options: SqliteStoreOptions = {},
): Promise<GonjaStateStore> {
  const tables = sqlLayout(options.tablePrefix)
  const db = new DatabaseSync(filename)
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
    for (const statement of tables.ddl) db.exec(statement)
  } catch (error) {
    db.close()
    throw error
  }
  return openStore(
    {
      async query(sql, args = []) {
        const statement = db.prepare(sql)
        const rows = statement.all(...args)
        return rows.map((row) => ({
          payload: String(row.payload),
          uses: Number(row.uses),
          revoked_at: row.revoked_at == null ? null : String(row.revoked_at),
        }))
      },
      async close() {
        db.close()
      },
    },
    tables,
  )
}
