import { Readable } from 'node:stream'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  DeleteObjectCommand,
  DeleteObjectTaggingCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  PutObjectTaggingCommand,
  type HeadObjectOutput,
} from '@aws-sdk/client-s3'
import { copyObject, readTags, tagHeader } from './copy.js'
import { GonjaError, type Input, type MoveResult } from './contracts.js'
import { asset, head, storageError, unoccupied, verified, writing, type Context } from './s3.js'
import {
  check,
  fileKey,
  flag,
  folderKey,
  header,
  integer,
  metadataFields,
  mime,
  tagFields,
  validateKey,
} from './validation.js'

export async function stat(ctx: Context, { key }: Input<'stat'>) {
  validateKey(key)
  const data = await head(ctx, key)
  return {
    ...asset(ctx, key, data),
    metadata: data.Metadata ?? {},
    cacheControl: data.CacheControl,
    tags: await readTags(ctx, key, data),
  }
}

export async function folder(ctx: Context, { key }: Input<'folder'>) {
  folderKey(key)
  await unoccupied(ctx, key)
  await ctx.client.send(
    new PutObjectCommand({
      Bucket: ctx.bucket,
      Key: key,
      Body: Buffer.alloc(0),
      ContentLength: 0,
      ContentType: 'application/x-directory',
      IfNoneMatch: '*',
    }),
  )
}

export async function remove(ctx: Context, { key }: Input<'remove'>) {
  validateKey(key)
  await ctx.client.send(new DeleteObjectCommand({ Bucket: ctx.bucket, Key: key }))
}

export async function edit(ctx: Context, input: Input<'edit'>) {
  const { key, metadata, tags, contentType, cacheControl } = input
  fileKey(key)
  const changeHeaders = metadata !== undefined || contentType !== undefined || cacheControl !== undefined
  check(changeHeaders || tags !== undefined, 'Specify at least one change.')
  const TagSet = tags === undefined ? undefined : tagFields(tags)
  const updatedTags = tags === undefined ? undefined : tagHeader(tags)
  const updatedMetadata = metadata === undefined ? undefined : metadataFields(metadata)
  if (contentType !== undefined) mime(contentType)
  if (cacheControl !== undefined) header(cacheControl)
  const data = await head(ctx, key)
  const previous = asset(ctx, key, data)
  const object = { Bucket: ctx.bucket, Key: key }
  if (changeHeaders) {
    const copy = await copyObject(ctx, key, key, data, true, {
      Metadata: updatedMetadata,
      ContentType: contentType ?? data.ContentType,
      CacheControl: (cacheControl ?? data.CacheControl) || undefined,
      Tagging: updatedTags,
    })
    const current = await stat(ctx, input)
    verified(copy.ETag === current.etag && current.size === previous.size)
    return current
  }
  const version = { ...object, VersionId: data.VersionId }
  if (TagSet?.length)
    await ctx.client.send(new PutObjectTaggingCommand({ ...version, Tagging: { TagSet } }))
  else await ctx.client.send(new DeleteObjectTaggingCommand(version))
  return stat(ctx, input)
}

// Multipart and encrypted sources can legitimately acquire a new ETag when
// copied. Hash the two conditional streams in that case, without buffering.
async function digest(ctx: Context, key: string, data: HeadObjectOutput) {
  const { Body } = await ctx.client.send(
    new GetObjectCommand({
      Bucket: ctx.bucket,
      Key: key,
      VersionId: data.VersionId,
      IfMatch: data.ETag,
    }),
  )
  verified(Body instanceof Readable)
  const hash = createHash('sha256')
  let bytes = 0
  for await (const chunk of Body) {
    bytes += chunk.length
    hash.update(chunk)
  }
  verified(bytes === data.ContentLength)
  return hash.digest('hex')
}

function sameMetadata(a: HeadObjectOutput, b: HeadObjectOutput) {
  return (
    a.ContentType === b.ContentType &&
    a.CacheControl === b.CacheControl &&
    a.ContentDisposition === b.ContentDisposition &&
    a.ContentEncoding === b.ContentEncoding &&
    a.ContentLanguage === b.ContentLanguage &&
    a.WebsiteRedirectLocation === b.WebsiteRedirectLocation &&
    a.Expires?.getTime() === b.Expires?.getTime() &&
    isDeepStrictEqual(a.Metadata ?? {}, b.Metadata ?? {})
  )
}

function unchanged(before: HeadObjectOutput, current: HeadObjectOutput) {
  return (
    before.ETag === current.ETag &&
    before.ContentLength === current.ContentLength &&
    before.VersionId === current.VersionId &&
    before.LastModified?.getTime() === current.LastModified?.getTime() &&
    sameMetadata(before, current)
  )
}

function transfer(
  ctx: Context,
  key: string,
  destination: string,
  overwrite: boolean,
  listedETag?: string,
) {
  return writing(ctx, [key, destination], () =>
    copyAndDelete(ctx, key, destination, overwrite, listedETag),
  )
}

async function copyAndDelete(
  ctx: Context,
  key: string,
  destination: string,
  overwrite: boolean,
  listedETag?: string,
) {
  const data = await head(ctx, key)
  const original = asset(ctx, key, data)
  if (listedETag !== undefined && listedETag !== original.etag) {
    throw new GonjaError('SOURCE_CHANGED', 'The source changed after listing and was retained.', 409)
  }
  if (!overwrite) await unoccupied(ctx, destination)
  const copy = await copyObject(ctx, key, destination, data, overwrite)
  // Never try to "roll back" by deleting an unverified destination. Another
  // writer may own it. Leave both keys in place on any ambiguity.
  const result = await head(ctx, destination)
  const moved = asset(ctx, destination, result)
  verified(
    copy.ETag === moved.etag &&
      original.size === moved.size &&
      (!copy.VersionId || copy.VersionId === result.VersionId) &&
      sameMetadata(data, result),
  )
  if (original.etag !== moved.etag && original.etag !== copy.fullPartETag) {
    verified((await digest(ctx, key, data)) === (await digest(ctx, destination, result)))
  }
  const [sourceTags, destinationTags] = await Promise.all([
    readTags(ctx, key, data),
    readTags(ctx, destination, result),
  ])
  verified(isDeepStrictEqual(sourceTags, destinationTags))
  const [from, to] = await Promise.all([head(ctx, key), head(ctx, destination)])
  verified(unchanged(result, to))
  if (!unchanged(data, from)) {
    throw new GonjaError('SOURCE_CHANGED', 'The source changed and was retained.', 409)
  }
  await ctx.client.send(
    new DeleteObjectCommand({ Bucket: ctx.bucket, Key: key, IfMatch: original.etag }),
  )
  return moved
}

export async function move(ctx: Context, { key, destination, overwrite }: Input<'move'>) {
  fileKey(key)
  fileKey(destination)
  check(key !== destination, 'Choose a different destination.')
  return transfer(ctx, key, destination, flag(overwrite))
}

export async function moveFolder(
  ctx: Context,
  { key, destination, after, limit = 50 }: Input<'moveFolder'>,
) {
  folderKey(key)
  folderKey(destination)
  check(
    !key.startsWith(destination) && !destination.startsWith(key),
    'Source and destination folders must not overlap.',
  )
  if (after !== undefined) {
    validateKey(after)
    check(after.startsWith(key), 'Invalid folder move cursor.')
  }
  const page = await ctx.client.send(
    new ListObjectsV2Command({
      Bucket: ctx.bucket,
      Prefix: key,
      StartAfter: after,
      MaxKeys: integer(limit, 1, 1000, 'Limit'),
    }),
  )
  const sources = (page.Contents ?? []).map((item) => {
    verified(item.Key && item.Key.startsWith(key))
    return { key: item.Key, etag: item.ETag }
  })
  const result: MoveResult = { moved: [], failures: [] }
  if (page.IsTruncated) {
    const last = sources.at(-1)?.key
    verified(last && last !== after)
    result.nextAfter = last
  }
  // Preserve S3 order for progress reporting while bounding concurrent copies.
  for (let i = 0; i < sources.length; i += 4) {
    const batch = await Promise.all(
      sources.slice(i, i + 4).map(async ({ key: sourceKey, etag }) => {
        const target = destination + sourceKey.slice(key.length)
        try {
          validateKey(sourceKey)
          validateKey(target)
          await transfer(ctx, sourceKey, target, false, etag)
          return { moved: target }
        } catch (error) {
          return { failure: { key: sourceKey, message: storageError(error).message } }
        }
      }),
    )
    for (const item of batch) {
      if (item.failure) result.failures.push(item.failure)
      else result.moved.push(item.moved)
    }
  }
  return result
}
