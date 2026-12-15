import { createClient } from '@gonja/ui/client'
import { mountExplorer, type SelectedAsset } from '@gonja/ui'
import { GonjaExplorer, GonjaPickerModal } from '@gonja/react'
import { createElement } from 'react'
import { Pool } from 'pg'
import { createStorage, type Profile } from '@gonja/core'
import { createHandler, createShareHandler, withMetadataStore } from '@gonja/server'
import { createSqliteStore } from '@gonja/server/sqlite'
import { createPostgresStore } from '@gonja/server/postgres'

const profiles: Profile[] = [
  {
    id: 'qa',
    region: 'us-east-1',
    endpoint: 'http://minio:9000',
    presignEndpoint: 'https://objects.example.org',
    buckets: [{ name: 'private-vault' }],
  },
]
const storage = withMetadataStore(createStorage(profiles), { apply: async () => {} }, async () => {})
const store = await createSqliteStore(':memory:', { tablePrefix: 'test_' })
const pool = new Pool()
const postgres = await createPostgresStore(pool, { schema: 'gonja', tablePrefix: 'gonja_' })
await postgres.close()
const handler = createHandler({
  profiles,
  storage,
  store,
  shareBaseUrl: '/s',
  resolveActor: async () => ({ id: 'user', permissions: ['object:read'] }),
})
const redeem = createShareHandler(handler)
const request = new Request('https://example.org/s/token')
await redeem(request, { params: Promise.resolve({ token: 'token' }) })
await handler.redeemShare(request, 'token')

const client = createClient({ baseUrl: '/api/gonja' })
const dispose = mountExplorer(document.createElement('div'), client)
client.setLocale('fa')
dispose.update({ locale: 'en' })
const selected: SelectedAsset[] | null = await client.openPicker({ accept: 'image/*' })
if (selected?.length) {
  const mimeType: string = selected[0].mimeType
  console.log(mimeType)
}
createElement(GonjaExplorer, { client })
createElement(GonjaPickerModal, { client, open: true, onClose: () => {} })
dispose()
