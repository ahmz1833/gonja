import type { AuditEvent, HistoryCursor, Location, Share, StateStore } from '@gonja/core/contracts'

function matches(item: Location & { key?: string }, location: Location, prefix: string) {
  return (
    item.profileId === location.profileId &&
    item.bucket === location.bucket &&
    (item.key ?? '').startsWith(prefix)
  )
}

function compare(a: HistoryCursor, b: HistoryCursor) {
  if (a.at !== b.at) return a.at < b.at ? 1 : -1
  return a.id < b.id ? 1 : a.id === b.id ? 0 : -1
}

const cursor = (share: Share) => ({ at: share.createdAt, id: share.token })

/** Ephemeral, single-process store. Use a shared transactional store across server replicas. */
export function createMemoryStore(): StateStore {
  const shares = new Map<string, Share>()
  const events: AuditEvent[] = []

  return {
    async createShare(share) {
      if (shares.has(share.token)) throw new Error('Duplicate share')
      shares.set(share.token, { ...share })
    },
    async getShare(token) {
      const share = shares.get(token)
      return share ? { ...share } : null
    },
    async consumeShare(token, now) {
      // There is no await between the validity checks and the increment.
      const share = shares.get(token)
      if (
        !share ||
        share.revokedAt !== null ||
        !(Date.parse(share.expiresAt) > Date.parse(now)) ||
        (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads)
      ) {
        return null
      }
      share.downloadCount++
      return { ...share }
    },
    async revokeShare(token, now) {
      const share = shares.get(token)
      if (!share || share.revokedAt !== null) return false
      share.revokedAt = now
      return true
    },
    async listShares(location, prefix, limit, before) {
      return [...shares.values()]
        .filter(
          (share) =>
            matches(share, location, prefix) &&
            (!before || compare(cursor(share), before) > 0) &&
            (!prefix || prefix.endsWith('/') || share.key === prefix),
        )
        .sort((a, b) => compare(cursor(a), cursor(b)))
        .slice(0, Math.max(0, limit))
        .map((share) => ({ ...share }))
    },
    async audit(event) {
      events.push(structuredClone(event))
    },
    async listAudit(location, prefix, limit, before) {
      const result = events
        .filter((event) => matches(event, location, prefix) && (!before || compare(event, before) > 0))
        .sort(compare)
        .slice(0, Math.max(0, limit))
      return structuredClone(result)
    },
  }
}
