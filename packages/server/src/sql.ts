import type { AuditEvent, HistoryCursor, Location, Share, StateStore } from '@gonja/core/contracts'

export type GonjaStateStore = StateStore & { close(): Promise<void> }

export type Value = string | number | null
export type Row = {
  payload: string
  uses: number
  revoked_at: string | null
}
interface Database {
  query(sql: string, args?: Value[]): Promise<Row[]>
  close(): Promise<void>
}

function identifier(value: string) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]{0,40}$/.test(value))
    throw new TypeError('Invalid SQL identifier.')
  return value
}

export function sqlLayout(tablePrefix = 'gonja_', schema?: string) {
  const prefix = identifier(tablePrefix)
  const namespace = schema === undefined ? '' : `"${identifier(schema)}"`
  const qualifier = namespace ? namespace + '.' : ''
  const shares = `${qualifier}"${prefix}shares"`
  const audit = `${qualifier}"${prefix}audit"`
  const ddl = [
    ...(namespace ? [`CREATE SCHEMA IF NOT EXISTS ${namespace}`] : []),
    `CREATE TABLE IF NOT EXISTS ${shares} (
    token TEXT PRIMARY KEY, profile_id TEXT NOT NULL, bucket TEXT NOT NULL, object_key TEXT NOT NULL,
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT,
    uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0), quota INTEGER CHECK (quota > 0), payload TEXT NOT NULL
  )`,
    `CREATE INDEX IF NOT EXISTS "${prefix}shares_recent" ON ${shares} (profile_id, bucket, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ${audit} (
    id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, bucket TEXT NOT NULL, object_key TEXT NOT NULL,
    created_at TEXT NOT NULL, payload TEXT NOT NULL
  )`,
    `CREATE INDEX IF NOT EXISTS "${prefix}audit_recent" ON ${audit} (profile_id, bucket, created_at DESC)`,
  ]
  return { shares, audit, ddl }
}

function readShare(row: Row): Share {
  return { ...JSON.parse(row.payload), downloadCount: row.uses, revokedAt: row.revoked_at }
}

export function openStore(db: Database, tables: ReturnType<typeof sqlLayout>): GonjaStateStore {
  const { shares, audit } = tables
  function history(
    table: 'shares' | 'audit',
    { profileId, bucket }: Location,
    prefix: string,
    limit: number,
    before?: HistoryCursor,
  ) {
    const id = table === 'shares' ? 'token' : 'id'
    const exact = table === 'shares' && prefix !== '' && !prefix.endsWith('/')
    const match = exact ? 'object_key=?' : 'substr(object_key,1,length(?))=?'
    const cursor = before ? `AND (created_at, ${id}) < (?, ?)` : ''
    return db.query(
      `SELECT * FROM ${tables[table]} WHERE profile_id=? AND bucket=? AND ${match} ${cursor}
       ORDER BY created_at DESC, ${id} DESC LIMIT ?`,
      [
        profileId,
        bucket,
        ...(exact ? [prefix] : [prefix, prefix]),
        ...(before ? [before.at, before.id] : []),
        limit,
      ],
    )
  }
  return {
    async createShare(s) {
      await db.query(
        `INSERT INTO ${shares}
        (token,profile_id,bucket,object_key,created_at,expires_at,revoked_at,uses,quota,payload)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [
          s.token,
          s.profileId,
          s.bucket,
          s.key,
          s.createdAt,
          s.expiresAt,
          s.revokedAt,
          s.downloadCount,
          s.maxDownloads,
          JSON.stringify(s),
        ],
      )
    },
    async getShare(token) {
      const [row] = await db.query(`SELECT * FROM ${shares} WHERE token=?`, [token])
      return row ? readShare(row) : null
    },
    async consumeShare(token, now) {
      const [row] = await db.query(
        `UPDATE ${shares} SET uses=uses+1
        WHERE token=? AND revoked_at IS NULL AND expires_at>? AND (quota IS NULL OR uses<quota)
        RETURNING *`,
        [token, now],
      )
      return row ? readShare(row) : null
    },
    async revokeShare(token, now) {
      const rows = await db.query(
        `UPDATE ${shares} SET revoked_at=?
        WHERE token=? AND revoked_at IS NULL RETURNING token`,
        [now, token],
      )
      return rows.length === 1
    },
    async listShares(location, prefix, limit, before) {
      const rows = await history('shares', location, prefix, limit, before)
      return rows.map(readShare)
    },
    async audit(event) {
      await db.query(
        `INSERT INTO ${audit} (id,profile_id,bucket,object_key,created_at,payload)
        VALUES (?,?,?,?,?,?)`,
        [event.id, event.profileId, event.bucket, event.key ?? '', event.at, JSON.stringify(event)],
      )
    },
    async listAudit(location, prefix, limit, before) {
      const rows = await history('audit', location, prefix, limit, before)
      return rows.map((row): AuditEvent => JSON.parse(row.payload))
    },
    close: () => db.close(),
  }
}
