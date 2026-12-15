import { DatabaseSync } from 'node:sqlite'
import { openStore } from './sql.js'

export function createSqliteStore(filename: string) {
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  return openStore({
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
  })
}
