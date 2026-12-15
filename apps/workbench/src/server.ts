import { createHandler } from '@gonja/server'
import { permissions, type Actor } from '@gonja/core/contracts'
import { localProfiles, getStore } from '../../shared/config.js'
import { start } from '../../shared/http.js'

const port = 4310
const hostname = '127.0.0.1'
const origin = 'http://' + hostname + ':' + port
const store = await getStore('postgres://gonja:gonja-test@127.0.0.1:15432/gonja')
const roles = new Map<string, Actor>([
  ['super_admin', { id: 'super_admin', permissions }],
  [
    'asset_manager',
    {
      id: 'asset_manager',
      permissions: permissions.filter((p) => p !== 'policy:write' && p !== 'upload:cleanup'),
    },
  ],
  [
    'editor',
    {
      id: 'editor',
      permissions: ['bucket:list', 'object:read', 'object:upload', 'object:mutate', 'link:presign'],
      allowedPrefixes: ['public/'],
      allowedBuckets: [{ profileId: 'local', bucket: 'public-assets' }],
    },
  ],
  ['viewer', { id: 'viewer', permissions: ['bucket:list', 'object:read'] }],
])
const api = createHandler({
  profiles: localProfiles,
  store,
  publicShareBaseUrl: origin + '/api/gonja',
  async resolveActor(req) {
    return roles.get(req.headers.get('x-gonja-role') ?? '') ?? null
  },
})
await start({ name: 'workbench', api, store, hostname, port, origin })
