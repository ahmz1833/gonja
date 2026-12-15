import { expect, it } from 'vitest'
import type { AuditEvent, Share } from '@gonja/core/contracts'
import { createMemoryStore } from '../src/index.js'

const location = { profileId: 'main', bucket: 'assets' }
const now = '2026-01-01T00:00:00.000Z'
const share: Share = {
  ...location,
  key: 'x%_/one',
  createdAt: now,
  createdBy: 'actor',
  token: 'first',
  expiresAt: '2026-01-01T01:00:00.000Z',
  revokedAt: null,
  forceDownload: false,
  maxDownloads: 3,
  downloadCount: 0,
}

it('stores snapshots and atomically enforces quota, expiry and revocation', async () => {
  const store = createMemoryStore()
  const original = { ...share }
  await store.createShare(original)
  original.maxDownloads = null
  await expect(store.createShare(share)).rejects.toThrow()
  const snapshot = await store.getShare(share.token)
  if (snapshot) snapshot.downloadCount = 10
  const results = await Promise.all(
    Array.from({ length: 32 }, () => store.consumeShare(share.token, now)),
  )
  expect(results.filter(Boolean).map((s) => s?.downloadCount)).toEqual([1, 2, 3])
  await store.createShare({ ...share, token: 'second', maxDownloads: null })
  expect(await store.consumeShare('second', share.expiresAt)).toBeNull()
  expect(await store.revokeShare('second', now)).toBe(true)
  expect(await store.revokeShare('second', now)).toBe(false)
  expect(await store.consumeShare('second', now)).toBeNull()
  expect(await store.getShare('unknown')).toBeNull()
})

it('filters literal prefixes, bucket pairs and limits, with newest entries first', async () => {
  const store = createMemoryStore()
  const later = '2026-01-01T00:30:00.000Z'
  await store.createShare({ ...share, token: 'newest', createdAt: later })
  await store.createShare(share)
  await store.createShare({ ...share, token: 'similar', key: 'xyz/one' })
  await store.createShare({ ...share, token: 'different', profileId: 'elsewhere' })
  const items = await store.listShares(location, 'x%_/', 1)
  expect(items.map((item) => item.token)).toEqual(['newest'])
  items[0].key = 'modified'
  expect((await store.getShare('newest'))?.key).toBe(share.key)
  const event: AuditEvent = {
    ...location,
    id: '1',
    key: share.key,
    actorId: 'actor',
    action: 'test',
    at: now,
    success: true,
    detail: { count: 1 },
  }
  await store.audit(event)
  await store.audit({ ...event, id: '2', key: undefined, at: later })
  await store.audit({ ...event, id: '3', bucket: 'other' })
  event.detail!.count = 4
  const log = await store.listAudit(location, 'x%_/', 10)
  expect(log).toHaveLength(1)
  expect(log[0].detail).toEqual({ count: 1 })
  log[0].detail!.count = 5
  expect((await store.listAudit(location, '', 2)).map((e) => e.detail?.count)).toEqual([1, 1])
  expect((await store.listAudit(location, '', 1))[0].id).toBe('2')
})
