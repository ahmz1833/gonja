import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  ListMultipartUploadsCommand,
  PutObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  GonjaError,
  type Fields,
  type Input,
  type Multipart,
  type PendingUpload,
  type UploadInput,
} from './contracts.js'
import { asset, head, publicLink, target, unoccupied, verified, type Context } from './s3.js'
import {
  check,
  encode,
  fileKey,
  flag,
  integer,
  mime,
  record,
  safeKey,
  validateKey,
  validatePrefix,
} from './validation.js'

const maxPart = 5 * 1024 ** 3
const maxParts = 10_000
const putOptions = { expiresIn: 900, signableHeaders: new Set(['content-type']) }

async function upload(
  ctx: Context,
  { key, contentType, size, overwrite }: UploadInput,
  maxSize: number,
) {
  fileKey(key)
  mime(contentType)
  integer(size, 0, maxSize, 'Size')
  if (!flag(overwrite)) await unoccupied(ctx, key)
  return { Bucket: ctx.bucket, Key: key, ContentType: contentType }
}

export async function signPut(ctx: Context, input: Input<'signPut'>) {
  const { size, overwrite } = input
  const object = await upload(ctx, input, maxPart)
  const headers: Fields = { 'Content-Type': object.ContentType }
  if (!overwrite) headers['If-None-Match'] = '*'
  // Content-Length is signed but the browser sets it from the Blob itself.
  const command = new PutObjectCommand({
    ...object,
    ContentLength: size,
    IfNoneMatch: headers['If-None-Match'],
  })
  return { url: await getSignedUrl(ctx.presignClient, command, putOptions), headers }
}

export async function startMultipart(ctx: Context, input: Input<'startMultipart'>) {
  const object = await upload(ctx, input, maxPart * maxParts)
  const { UploadId } = await ctx.client.send(new CreateMultipartUploadCommand(object))
  verified(UploadId)
  return { uploadId: UploadId }
}

function multipart(ctx: Context, { key, uploadId }: Multipart) {
  fileKey(key)
  check(typeof uploadId === 'string' && /^[!-~]{1,2048}$/.test(uploadId), 'Invalid multipart upload ID.')
  return { Bucket: ctx.bucket, Key: key, UploadId: uploadId }
}

export async function signPart(ctx: Context, input: Input<'signPart'>) {
  const command = new UploadPartCommand({
    ...multipart(ctx, input),
    PartNumber: integer(input.partNumber, 1, maxParts, 'Part number'),
    ContentLength: integer(input.size, 1, maxPart, 'Part size'),
  })
  return {
    url: await getSignedUrl(ctx.presignClient, command, { expiresIn: putOptions.expiresIn }),
    headers: {},
  }
}

export async function finishMultipart(ctx: Context, input: Input<'finishMultipart'>) {
  const { key, parts } = input
  const object = multipart(ctx, input)
  check(
    Array.isArray(parts) && parts.length > 0 && parts.length <= maxParts,
    'Invalid multipart manifest.',
  )
  const Parts = parts.map((part, index) => {
    check(record(part) && part.partNumber === index + 1, 'Parts must be consecutive and start at 1.')
    const tag = part.etag
    check(
      typeof tag === 'string' && /^(?:"[!#-~]{1,256}"|[!#-~]{1,256})$/.test(tag),
      'Invalid part ETag.',
    )
    return { PartNumber: part.partNumber, ETag: tag }
  })
  const overwrite = flag(input.overwrite)
  if (!overwrite) await unoccupied(ctx, key)
  const completed = await ctx.client.send(
    new CompleteMultipartUploadCommand({
      ...object,
      MultipartUpload: { Parts },
      IfNoneMatch: overwrite ? undefined : '*',
    }),
  )
  const current = asset(ctx, key, await head(ctx, key))
  verified(completed.ETag && completed.ETag === current.etag)
  return current
}

export async function abortMultipart(ctx: Context, input: Input<'abortMultipart'>) {
  await ctx.client.send(new AbortMultipartUploadCommand(multipart(ctx, input)))
}

export async function pending(ctx: Context, { prefix, olderThanSeconds = 0 }: Input<'pending'>) {
  validatePrefix(prefix)
  const cutoff = Date.now() - integer(olderThanSeconds, 0, Number.MAX_SAFE_INTEGER, 'Age') * 1000
  const result: PendingUpload[] = []
  let KeyMarker: string | undefined, UploadIdMarker: string | undefined
  while (true) {
    // Some MinIO builds treat Prefix as an exact key here. This admin-only
    // operation scans the bucket and filters each page before returning data.
    const page = await ctx.client.send(
      new ListMultipartUploadsCommand({
        Bucket: ctx.bucket,
        Prefix: ctx.customEndpoint ? undefined : prefix,
        KeyMarker,
        UploadIdMarker,
      }),
    )
    for (const { Key, UploadId, Initiated } of page.Uploads ?? []) {
      verified(Key && UploadId && Initiated)
      if (!Key.startsWith(prefix) || !safeKey(Key) || Key.endsWith('/')) continue
      if (!olderThanSeconds || Initiated.getTime() <= cutoff) {
        result.push({ ...target(ctx, Key), uploadId: UploadId, initiated: Initiated.toISOString() })
      }
    }
    if (!page.IsTruncated) return result
    verified(
      page.NextKeyMarker &&
        (page.NextKeyMarker !== KeyMarker || page.NextUploadIdMarker !== UploadIdMarker),
    )
    KeyMarker = page.NextKeyMarker
    UploadIdMarker = page.NextUploadIdMarker
  }
}

export async function publicUrl(ctx: Context, { key }: Input<'publicUrl'>) {
  validateKey(key)
  const url = publicLink(ctx, key)
  if (!url) throw new GonjaError('NO_PUBLIC_URL', 'This bucket has no configured public URL.', 409)
  return { url }
}

export function disposition(filename: string, download: boolean) {
  fileKey(filename)
  check(!filename.includes('/'), 'Expected a filename without a path.')
  const ascii = filename.replace(/[^A-Za-z0-9 ._+-]/gu, '_')
  return `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encode(filename)}`
}

export async function signGet(
  ctx: Context,
  { key, ttlSeconds, forceDownload, filename }: Input<'signGet'>,
) {
  fileKey(key)
  const download = flag(forceDownload)
  const name = filename === undefined ? key.slice(key.lastIndexOf('/') + 1) : filename
  const command = new GetObjectCommand({
    Bucket: ctx.bucket,
    Key: key,
    ResponseContentDisposition:
      download || filename !== undefined ? disposition(name, download) : undefined,
  })
  return {
    url: await getSignedUrl(ctx.presignClient, command, {
      expiresIn: integer(ttlSeconds, 1, 604800, 'TTL'),
    }),
  }
}
