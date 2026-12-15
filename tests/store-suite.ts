import { expect, test } from 'vitest'
import type { StateStore, Share, AuditEvent } from '@gonja/core/contracts'

export function checkPersistence(label: string, open: () => Promise<StateStore>) {
  test(label + ' preserves quotas, revocation and scoped audit across restarts', async () => {
    const location = { profileId: crypto.randomUUID(), bucket: 'private-vault' }
    const now = new Date().toISOString()
    const share: Share = {
      ...location,
      key: 'a_%/file',
      token: crypto.randomUUID(),
      createdAt: now,
      createdBy: 'tester',
      expiresAt: new Date(Date.now() + 60000).toISOString(),
      maxDownloads: 3,
      downloadCount: 0,
      revokedAt: null,
      forceDownload: false,
    }
    const event: AuditEvent = {
      ...location,
      key: share.key,
      id: crypto.randomUUID(),
      at: now,
      actorId: 'tester',
      action: 'createShare',
      success: true,
      detail: { objectSize: 888 },
    }
    const db = await open()
    try {
      await db.createShare(share)
      await expect(db.createShare(share)).rejects.toThrow()
      await db.createShare({ ...share, token: crypto.randomUUID(), key: 'axx/not-a-match' })
      await db.audit(event)
      await db.audit({ ...event, id: crypto.randomUUID(), key: 'axx/not-a-match' })
      const hits = await Promise.all(Array.from({ length: 25 }, () => db.consumeShare(share.token, now)))
      expect(hits.filter(Boolean)).toHaveLength(3)
      expect(await db.consumeShare(share.token, now)).toBeNull()
      expect(await db.listAudit(location, 'a_%/', 10)).toEqual([event])
      expect(await db.listShares(location, 'a_%/', 10)).toEqual([{ ...share, downloadCount: 3 }])
      const [latest] = await db.listShares(location, '', 1)
      const previous = await db.listShares(location, '', 1, { at: latest.createdAt, id: latest.token })
      expect(previous).toHaveLength(1)
      expect(previous[0].token).not.toBe(latest.token)
      const [lastEvent] = await db.listAudit(location, '', 1)
      await db.audit({ ...event, id: crypto.randomUUID(), at: share.expiresAt })
      const older = await db.listAudit(location, '', 5, lastEvent)
      expect(older).toHaveLength(1)
      expect(older[0].id).not.toBe(lastEvent.id)
      expect(await db.listShares({ ...location, bucket: 'other' }, '', 10)).toEqual([])
      expect(await db.listAudit({ ...location, profileId: 'other' }, '', 10)).toEqual([])
    } finally {
      await db.close?.()
    }
    const reopened = await open()
    try {
      expect((await reopened.getShare(share.token))?.downloadCount).toBe(3)
      const token = crypto.randomUUID()
      await reopened.createShare({ ...share, token, maxDownloads: null })
      expect(await reopened.consumeShare(token, share.expiresAt)).toBeNull()
      expect(await reopened.revokeShare(token, now)).toBe(true)
      expect(await reopened.consumeShare(token, now)).toBeNull()
      expect((await reopened.getShare(token))?.revokedAt).toBe(now)
      expect(await reopened.listAudit(location, '', 1)).toHaveLength(1)
    } finally {
      await reopened.close?.()
    }
  })
}
