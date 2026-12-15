import type { Profile } from '@gonja/core/contracts'
import { createPostgresStore } from '@gonja/server/postgres'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export const localProfiles: Profile[] = [
  {
    id: 'local',
    label: 'Local MinIO',
    region: 'us-east-1',
    forcePathStyle: true,
    endpoint: 'http://127.0.0.1:19000',
    credentials: { accessKeyId: 'gonja-local', secretAccessKey: 'gonja-local-secret' },
    buckets: [
      { name: 'public-assets', publicBaseUrl: 'http://127.0.0.1:19000/public-assets' },
      { name: 'private-vault' },
    ],
  },
]
export async function getProfiles(): Promise<Profile[]> {
  const json = process.env.GONJA_PROFILES_FILE
    ? await readFile(process.env.GONJA_PROFILES_FILE, 'utf8')
    : process.env.GONJA_PROFILES
  if (json) return JSON.parse(json)
  if (process.env.GONJA_LOCAL === '1') return localProfiles
  throw new Error('Configure GONJA_PROFILES_FILE or GONJA_PROFILES. For local QA set GONJA_LOCAL=1.')
}
export async function getStore(url?: string) {
  if (url) return createPostgresStore(url)
  const { createSqliteStore } = await import('@gonja/server/sqlite')
  const file = process.env.SQLITE_PATH ?? 'data/gonja.sqlite'
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  return createSqliteStore(file)
}
