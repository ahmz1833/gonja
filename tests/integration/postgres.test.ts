import { createPostgresStore } from '../../packages/server/src/postgres.js'
import { checkPersistence } from '../store-suite.js'

checkPersistence('PostgreSQL', () =>
  createPostgresStore('postgres://gonja:gonja-test@127.0.0.1:15432/gonja'),
)
