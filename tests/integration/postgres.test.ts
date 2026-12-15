import { Pool } from 'pg'
import { afterAll, expect, it } from 'vitest'
import { createPostgresStore } from '../../packages/server/src/postgres.js'
import { checkPersistence } from '../store-suite.js'

const connectionString = 'postgres://gonja:gonja-test@127.0.0.1:15432/gonja'
const pool = new Pool({ connectionString })
const unique = () => 'test_' + crypto.randomUUID().replaceAll('-', '') + '_'
const schema = unique()
const tablePrefix = unique()
const concurrentSchema = unique()
const hostTable = `public."${tablePrefix}shares"`

afterAll(async () => {
  try {
    await pool.query(`DROP TABLE IF EXISTS ${hostTable}`)
    await pool.query(`DROP SCHEMA IF EXISTS "${schema}", "${concurrentSchema}" CASCADE`)
  } finally {
    await pool.end()
  }
})

checkPersistence('PostgreSQL with a schema and table prefix', () =>
  createPostgresStore(connectionString, { schema, tablePrefix }),
)

it('isolates the tables and indexes from public and leaves the host pool open', async () => {
  await pool.query(`CREATE TABLE ${hostTable} (marker text)`)
  await pool.query(`INSERT INTO ${hostTable} VALUES ('host data')`)
  const store = await createPostgresStore(pool, { schema, tablePrefix })
  try {
    expect(await store.getShare('missing')).toBeNull()
    expect(await store.revokeShare('missing', new Date().toISOString())).toBe(false)
  } finally {
    await store.close()
  }
  expect((await pool.query(`SELECT * FROM ${hostTable}`)).rows).toEqual([{ marker: 'host data' }])
  const tables = await pool.query(
    'SELECT schemaname, tablename FROM pg_tables WHERE tablename = ANY($1) ORDER BY tablename, schemaname',
    [[tablePrefix + 'audit', tablePrefix + 'shares']],
  )
  expect(tables.rows).toEqual([
    { schemaname: schema, tablename: tablePrefix + 'audit' },
    { schemaname: 'public', tablename: tablePrefix + 'shares' },
    { schemaname: schema, tablename: tablePrefix + 'shares' },
  ])
  const indexes = await pool.query(
    'SELECT schemaname, indexname FROM pg_indexes WHERE indexname = ANY($1) ORDER BY indexname',
    [[tablePrefix + 'audit_recent', tablePrefix + 'shares_recent']],
  )
  expect(indexes.rows).toEqual([
    { schemaname: schema, indexname: tablePrefix + 'audit_recent' },
    { schemaname: schema, indexname: tablePrefix + 'shares_recent' },
  ])
})

it('ends an owned pool and honors its search path without an explicit schema', async () => {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`)
  const store = await createPostgresStore({ connectionString, options: '-c search_path=' + schema })
  try {
    expect(await store.getShare('missing')).toBeNull()
    await pool.query(`SELECT * FROM "${schema}".gonja_shares LIMIT 0`)
  } finally {
    await store.close()
  }
  await expect(store.getShare('missing')).rejects.toThrow(/pool after calling end/i)
})

it('serializes five migrations on a new schema through a duck-typed pool', async () => {
  const host = { query: pool.query.bind(pool), connect: pool.connect.bind(pool) }
  const stores = await Promise.all(
    Array.from({ length: 5 }, () =>
      createPostgresStore(host, { schema: concurrentSchema, tablePrefix }),
    ),
  )
  try {
    for (const store of stores) expect(await store.getShare('missing')).toBeNull()
  } finally {
    await Promise.all(stores.map((store) => store.close()))
  }
})
