import { readFile } from 'node:fs/promises'
import { createHandler, createShareHandler } from '@gonja/server'
import { getProfiles, getStore } from '../../shared/config.js'
import { start } from '../../shared/http.js'
import { createAuth } from './auth.js'

const port = Number(process.env.PORT ?? 4311)
const hostname = process.env.HOST ?? '127.0.0.1'
const origin = process.env.GONJA_ORIGIN ?? 'http://127.0.0.1:' + port
const username = process.env.GONJA_ADMIN_USER ?? 'admin'
const auth = await createAuth(
  username,
  process.env.GONJA_ADMIN_PASSWORD_FILE
    ? (await readFile(process.env.GONJA_ADMIN_PASSWORD_FILE, 'utf8')).trimEnd()
    : (process.env.GONJA_ADMIN_PASSWORD ?? ''),
  new URL(origin).protocol === 'https:',
)
const profiles = await getProfiles()
const store = await getStore(process.env.DATABASE_URL)
const api = createHandler({
  profiles,
  store,
  resolveActor: auth.resolveActor,
  shareBaseUrl: process.env.GONJA_SHARE_BASE_URL ?? origin + '/s',
})
await start({
  name: 'standalone',
  auth,
  api,
  share: createShareHandler(api),
  store,
  origin,
  hostname,
  port,
})
