import { it, expect, vi } from 'vitest'
import { createStorage } from '@gonja/core'
import { withMetadataStore } from '../../packages/server/src/metadata.js'
import { localProfiles } from '../../apps/shared/config.js'

it('indexes only successful folder moves and isolates index failures from completed S3 operations', async () => {
  const base = createStorage(localProfiles)
  const location = { profileId: 'local', bucket: 'private-vault' }
  const report = { moved: ['to/nested/a'], failures: [{ key: 'from/b', message: 'Conflict' }] }
  base.moveFolder = async () => report
  const apply = vi.fn().mockRejectedValue(new Error('Index unavailable'))
  const onError = vi.fn()
  const storage = withMetadataStore(base, { apply }, onError)
  expect(await storage.moveFolder({ ...location, key: 'from/', destination: 'to/' })).toEqual(report)
  const changes = [
    {
      type: 'move',
      source: { ...location, key: 'from/nested/a' },
      destination: { ...location, key: 'to/nested/a' },
    },
  ]
  expect(apply).toHaveBeenCalledWith(changes)
  expect(onError).toHaveBeenCalledWith(expect.any(Error), changes)
})
