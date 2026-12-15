import { Pool, type PoolConfig } from 'pg'
import { openStore } from './sql.js'

export function createPostgresStore(config: string | PoolConfig) {
  const pool = new Pool(typeof config === 'string' ? { connectionString: config } : config)
  pool.on('error', (error) => console.error('Gonja idle database connection failed', error.name))
  return openStore({
    async query(sql, args = []) {
      let index = 0
      const result = await pool.query(
        sql.replaceAll('?', () => '$' + ++index),
        args,
      )
      return result.rows
    },
    close: () => pool.end(),
  })
}
