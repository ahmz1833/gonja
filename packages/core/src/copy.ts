import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  GetObjectTaggingCommand,
  PutObjectCommand,
  UploadPartCopyCommand,
  type HeadObjectOutput,
} from '@aws-sdk/client-s3'
import { GonjaError, type Fields } from './contracts.js'
import { verified, type Context } from './s3.js'
import { encode, encodedKey } from './validation.js'

interface Replacement {
  Metadata?: Fields
  ContentType?: string
  CacheControl?: string
  Tagging?: string
}

export async function readTags(ctx: Context, key: string, data: HeadObjectOutput): Promise<Fields> {
  const { TagSet } = await ctx.client.send(
    new GetObjectTaggingCommand({
      Bucket: ctx.bucket,
      Key: key,
      VersionId: data.VersionId,
    }),
  )
  return Object.fromEntries(
    (TagSet ?? []).map((tag) => {
      verified(tag.Key && tag.Value !== undefined)
      return [tag.Key, tag.Value]
    }),
  )
}

export function tagHeader(tags: Fields) {
  return Object.entries(tags)
    .map(([k, v]) => encode(k) + '=' + encode(v))
    .join('&')
}

export async function copyObject(
  ctx: Context,
  key: string,
  destination: string,
  data: HeadObjectOutput,
  overwrite: boolean,
  replacement?: Replacement,
) {
  const size = data.ContentLength
  verified(size !== undefined && data.ETag)
  const target = { Bucket: ctx.bucket, Key: destination }
  // A self-copy must match the current source. Pinning an older version
  // could overwrite a concurrent write on providers ignoring destination If-Match.
  const version = data.VersionId && !replacement ? '?versionId=' + encode(data.VersionId) : ''
  const source = {
    CopySource: ctx.bucket + '/' + encodedKey(key) + version,
    CopySourceIfMatch: data.ETag,
  }
  const condition = {
    IfMatch: replacement ? data.ETag : undefined,
    IfNoneMatch: overwrite ? undefined : '*',
  }
  const options = {
    StorageClass: data.StorageClass,
    WebsiteRedirectLocation: data.WebsiteRedirectLocation,
    ServerSideEncryption: data.ServerSideEncryption,
    SSEKMSKeyId: data.SSEKMSKeyId,
    BucketKeyEnabled: data.BucketKeyEnabled,
  }
  const headers = {
    ContentType: data.ContentType,
    CacheControl: data.CacheControl,
    ContentDisposition: data.ContentDisposition,
    ContentEncoding: data.ContentEncoding,
    ContentLanguage: data.ContentLanguage,
    Expires: data.Expires,
    ...replacement,
    Metadata: replacement?.Metadata ?? data.Metadata,
  }
  const maxPart = 5 * 1024 ** 3
  // MinIO can ignore If-None-Match on CopyObject. For custom endpoints
  // commit a server-side part copy with a conditional Complete instead.
  const multipart = size > maxPart || (ctx.customEndpoint && !overwrite)
  if (data.MissingMeta && (multipart || replacement) && !replacement?.Metadata)
    throw new GonjaError(
      'INCOMPLETE_METADATA',
      'The storage provider omitted metadata that could be lost.',
      409,
    )
  if (!multipart) {
    const copy = await ctx.client.send(
      new CopyObjectCommand({
        ...target,
        ...options,
        ...source,
        ...condition,
        ...(replacement && headers),
        MetadataDirective: replacement ? 'REPLACE' : 'COPY',
        TaggingDirective: replacement?.Tagging !== undefined ? 'REPLACE' : 'COPY',
      }),
    )
    return { ETag: copy.CopyObjectResult?.ETag, VersionId: copy.VersionId, fullPartETag: undefined }
  }

  const Tagging = replacement?.Tagging ?? tagHeader(await readTags(ctx, key, data))
  const input = { ...target, ...options, ...headers, Tagging: Tagging || undefined }
  if (size === 0) {
    const empty = await ctx.client.send(
      new PutObjectCommand({ ...input, ...condition, Body: Buffer.alloc(0), ContentLength: 0 }),
    )
    return { ETag: empty.ETag, VersionId: empty.VersionId, fullPartETag: undefined }
  }
  const { UploadId } = await ctx.client.send(new CreateMultipartUploadCommand(input))
  verified(UploadId)
  const upload = { ...target, UploadId }
  try {
    const Parts: { PartNumber: number; ETag: string }[] = []
    for (let offset = 0; offset < size; offset += maxPart) {
      const PartNumber = Parts.length + 1
      const part = await ctx.client.send(
        new UploadPartCopyCommand({
          ...upload,
          ...source,
          PartNumber,
          CopySourceRange:
            size > maxPart ? `bytes=${offset}-${Math.min(offset + maxPart, size) - 1}` : undefined,
        }),
      )
      const ETag = part.CopyPartResult?.ETag
      verified(ETag)
      Parts.push({ PartNumber, ETag })
    }
    const copy = await ctx.client.send(
      new CompleteMultipartUploadCommand({
        ...upload,
        ...condition,
        MultipartUpload: { Parts },
      }),
    )
    return {
      ETag: copy.ETag,
      VersionId: copy.VersionId,
      fullPartETag: Parts.length === 1 ? Parts[0].ETag : undefined,
    }
  } catch (error) {
    // The original failure is more useful. An unsuccessful abort remains
    // visible to the administrator through the pending uploads API.
    await ctx.client.send(new AbortMultipartUploadCommand(upload)).catch(() => {})
    throw error
  }
}
