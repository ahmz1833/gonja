import { DatabaseSync } from 'node:sqlite'
import { afterAll, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSqliteStore } from '../../packages/server/src/sqlite.js'
import { checkPersistence } from '../store-suite.js'

const dir = mkdtempSync(join(tmpdir(), 'gonja-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
checkPersistence('SQLite', () => createSqliteStore(join(dir, 'db.sqlite')))

const prefixed = join(dir, 'prefixed.sqlite')
checkPersistence('SQLite with a custom prefix', () =>
  createSqliteStore(prefixed, { tablePrefix: 'custom_' }),
)

it('applies validated prefixes to SQLite tables and indexes', async () => {
  await expect(createSqliteStore(':memory:', { tablePrefix: 'bad.name' })).rejects.toThrow(TypeError)
  const file = join(dir, 'names.sqlite')
  const store = await createSqliteStore(file, { tablePrefix: 'custom_' })
  await store.close()
  const db = new DatabaseSync(file)
  try {
    const rows = db
      .prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
    expect(rows.map((row) => row.name)).toEqual([
      'custom_audit',
      'custom_audit_recent',
      'custom_shares',
      'custom_shares_recent',
    ])
  } finally {
    db.close()
  }
})
