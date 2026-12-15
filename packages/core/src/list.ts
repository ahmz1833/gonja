import { createHash } from 'node:crypto'
import { ListObjectsV2Command } from '@aws-sdk/client-s3'
import { GonjaError, type Asset, type Listing, type ListInput } from './contracts.js'
import { asset, verified, type Context } from './s3.js'
import { check, integer, record, safeKey, validateKey, validatePrefix } from './validation.js'

interface Position {
  key: string
  rank: number
}
interface Entry extends Position {
  file?: Asset
}

function readCursor(cursor: string, scope: string, prefix: string): Position {
  try {
    if (typeof cursor === 'string' && cursor.length <= 8192 && /^[A-Za-z0-9_-]+$/.test(cursor)) {
      const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
      if (
        record(value) &&
        value.scope === scope &&
        typeof value.key === 'string' &&
        value.key.startsWith(prefix) &&
        value.key !== prefix &&
        typeof value.rank === 'number' &&
        Number.isSafeInteger(value.rank)
      ) {
        validateKey(value.key)
        return { key: value.key, rank: value.rank }
      }
    }
  } catch {
    /* malformed or stale cursor */
  }
  throw new GonjaError('INVALID_CURSOR', 'Invalid cursor for this listing.')
}

export async function list(ctx: Context, input: ListInput): Promise<Listing> {
  const { prefix, search = '', sort = 'name', order = 'asc', limit = 100, cursor } = input
  validatePrefix(prefix)
  integer(limit, 1, 1000, 'Limit')
  check(typeof search === 'string' && search.length <= 1024, 'Invalid search term.')
  check(
    ['name', 'date', 'size'].includes(sort) && ['asc', 'desc'].includes(order),
    'Invalid sort order.',
  )
  const needle = search.toLowerCase()
  const scope = createHash('sha256')
    .update(JSON.stringify([ctx.profileId, ctx.bucket, prefix, needle, sort, order]))
    .digest('base64url')
  const after = cursor === undefined ? undefined : readCursor(cursor, scope, prefix)
  const direction = order === 'asc' ? 1 : -1
  const byName = sort === 'name'
  const inS3Order = byName && order === 'asc'
  // General-purpose S3 buckets sort by UTF-8 bytes. The complete key also
  // breaks ties between files with the same size or last-modified time.
  function compare(a: Position, b: Position) {
    if (!byName && a.key.endsWith('/') !== b.key.endsWith('/')) return a.key.endsWith('/') ? -1 : 1
    return direction * (a.rank - b.rank || Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)))
  }
  function include(key: string) {
    if (key === prefix || !key.startsWith(prefix)) return false
    const name = key.slice(prefix.length).replace(/\/$/, '')
    return !name.includes('/') && name.toLowerCase().includes(needle) && safeKey(key)
  }
  const entries: Entry[] = []
  let token: string | undefined
  do {
    const page = await ctx.client.send(
      new ListObjectsV2Command({
        Bucket: ctx.bucket,
        Prefix: prefix,
        Delimiter: '/',
        ContinuationToken: token,
        StartAfter: inS3Order && !token ? after?.key : undefined,
        MaxKeys: inS3Order && !needle ? Math.min(1000, limit + 2) : 1000,
      }),
    )
    for (const { Prefix: key } of page.CommonPrefixes ?? []) {
      if (!key?.endsWith('/') || !include(key)) continue
      const entry = { key, rank: 0 }
      if (!after || compare(entry, after) > 0) entries.push(entry)
    }
    for (const { Key: key, Size, ETag, LastModified } of page.Contents ?? []) {
      if (!key || key.endsWith('/') || !include(key)) continue
      const file = asset(ctx, key, { ContentLength: Size, ETag, LastModified })
      const rank = byName ? 0 : sort === 'size' ? file.size : Date.parse(file.lastModified)
      const entry = { key, rank, file }
      if (!after || compare(entry, after) > 0) entries.push(entry)
    }
    // Non-native orders need a full scan. Keep only the best page and a
    // lookahead entry, so memory is bounded even in very large folders.
    entries.sort(compare)
    if (entries.length > limit) {
      entries.length = limit + 1
      if (inS3Order) break
    }
    if (!page.IsTruncated) break
    verified(page.NextContinuationToken && page.NextContinuationToken !== token)
    token = page.NextContinuationToken
  } while (token)
  const result: Listing = { folders: [], files: [] }
  for (const entry of entries.slice(0, limit)) {
    if (entry.file) result.files.push(entry.file)
    else result.folders.push(entry.key)
  }
  if (entries.length > limit) {
    const { key, rank } = entries[limit - 1]
    result.cursor = Buffer.from(JSON.stringify({ scope, key, rank })).toString('base64url')
  }
  return result
}
