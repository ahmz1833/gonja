import { afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSqliteStore } from '../../packages/server/src/sqlite.js'
import { checkPersistence } from '../store-suite.js'

const dir = mkdtempSync(join(tmpdir(), 'gonja-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
checkPersistence('SQLite', () => createSqliteStore(join(dir, 'db.sqlite')))
