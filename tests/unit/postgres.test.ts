import { expect, it, vi } from 'vitest'
import { createPostgresStore } from '../../packages/server/src/postgres.js'

it('validates schema names and prefixes before connecting', async () => {
  const pool = { query: vi.fn(), connect: vi.fn() }
  for (const name of ['', '1table', 'UPPER', 'a.b', 'bad"', 'a-b', 'x'.repeat(42)]) {
    await expect(createPostgresStore(pool, { schema: name })).rejects.toThrow(TypeError)
    await expect(createPostgresStore(pool, { tablePrefix: name })).rejects.toThrow(TypeError)
  }
  expect(pool.connect).not.toHaveBeenCalled()
})

it('rolls a failed migration back on the checked-out client and releases it', async () => {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.startsWith('CREATE TABLE')) throw new Error('DDL failed')
    }),
    release: vi.fn(),
  }
  const pool = { query: vi.fn(), connect: vi.fn(async () => client) }
  await expect(createPostgresStore(pool, { schema: 'select' })).rejects.toThrow('DDL failed')
  expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
    'BEGIN',
    expect.stringContaining('pg_advisory_xact_lock'),
    'CREATE SCHEMA IF NOT EXISTS "select"',
    expect.stringContaining('CREATE TABLE IF NOT EXISTS "select"."gonja_shares"'),
    'ROLLBACK',
  ])
  expect(client.release).toHaveBeenCalledOnce()
  expect(pool.query).not.toHaveBeenCalled()
})
