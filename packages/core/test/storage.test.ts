import { Readable } from 'node:stream'
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetBucketPolicyCommand,
  GetObjectCommand,
  GetObjectTaggingCommand,
  HeadObjectCommand,
  ListMultipartUploadsCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
  S3Client,
  UploadPartCopyCommand,
} from '@aws-sdk/client-s3'
import { afterEach, expect, it, vi } from 'vitest'
import { createStorage, GonjaError } from '../src/index.js'
import { preview } from '../src/policy.js'

const profile = { id: 'qa', region: 'us-east-1', buckets: [{ name: 'assets' }] }
const loc = { profileId: 'qa', bucket: 'assets' }
const input = { ...loc, key: 'from/a + ?#.txt', destination: 'to/b' }
const storage = createStorage([profile])
const original = {
  ETag: '"a"',
  ContentLength: 3,
  LastModified: new Date(0),
  Metadata: { stage: 'ready' },
}
const notFound = Object.assign(new Error('internal'), {
  name: 'NotFound',
  $metadata: { httpStatusCode: 404 },
})
const conflict = Object.assign(new Error('internal'), {
  name: 'PreconditionFailed',
  $metadata: { httpStatusCode: 412 },
})

afterEach(() => vi.restoreAllMocks())

it('uses the external host for every signature and the internal host for S3 commands', async () => {
  const endpoints: string[] = []
  vi.spyOn(S3Client.prototype, 'send').mockImplementation(async function (this: S3Client) {
    endpoints.push((await this.config.endpoint!()).hostname)
    throw notFound
  })
  const split = createStorage([
    {
      ...profile,
      endpoint: 'http://minio:9000',
      presignEndpoint: 'https://files.example/',
      credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
      forcePathStyle: true,
    },
  ])
  const put = await split.signPut({ ...input, size: 3, contentType: 'text/plain' })
  const part = await split.signPart({ ...input, uploadId: 'test', partNumber: 1, size: 3 })
  const get = await split.signGet({ ...input, ttlSeconds: 60 })
  for (const { url } of [put, part, get]) {
    expect(new URL(url).origin).toBe('https://files.example')
    expect(new URL(url).pathname).toMatch(/^\/assets\//)
  }
  expect(endpoints).toEqual(['minio'])
})

function mockSend(handler: (command: unknown) => unknown) {
  const sent: unknown[] = []
  vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command) => {
    sent.push(command)
    return handler(command)
  })
  return sent
}

it('guards the source, destination and delete and re-reads the source after the copy', async () => {
  let copied = false
  const sent = mockSend((command) => {
    if (command instanceof HeadObjectCommand) {
      if (!copied && command.input.Key === input.destination) throw notFound
      return original
    }
    if (command instanceof CopyObjectCommand) {
      copied = true
      return { CopyObjectResult: { ETag: original.ETag } }
    }
    if (command instanceof GetObjectTaggingCommand) return {}
    if (command instanceof DeleteObjectCommand) return {}
    throw Error('Unexpected storage command')
  })
  expect(await storage.move(input)).toMatchObject({ key: input.destination, size: 3 })
  expect(sent.map((c) => (c as object).constructor.name)).toEqual([
    'HeadObjectCommand',
    'HeadObjectCommand',
    'CopyObjectCommand',
    'HeadObjectCommand',
    'GetObjectTaggingCommand',
    'GetObjectTaggingCommand',
    'HeadObjectCommand',
    'HeadObjectCommand',
    'DeleteObjectCommand',
  ])
  expect(sent[2]).toMatchObject({
    input: {
      CopySource: 'assets/from/a%20%2B%20%3F%23.txt',
      CopySourceIfMatch: original.ETag,
      IfNoneMatch: '*',
    },
  })
  expect(sent.at(-1)).toMatchObject({ input: { Key: input.key, IfMatch: original.ETag } })
})

it.each([
  'missing source etag',
  'missing copy etag',
  'wrong destination size',
  'wrong copy etag',
  'lost metadata',
  'lost tags',
  'lost content type',
  'wrong bytes',
  'truncated stream',
  'source changed',
  'source version changed',
  'conditional copy failed',
  'destination inaccessible',
])('never deletes either key when verification fails (%s)', async (reason) => {
  let copied = false
  const sent = mockSend((command) => {
    if (command instanceof HeadObjectCommand) {
      if (command.input.Key === input.key) {
        if (reason === 'missing source etag') return { ...original, ETag: undefined }
        if (copied && reason === 'source changed') return { ...original, ETag: '"new"' }
        if (copied && reason === 'source version changed') return { ...original, VersionId: 'new' }
        return original
      }
      if (reason === 'destination inaccessible')
        throw Object.assign(new Error('secret'), { name: 'AccessDenied' })
      if (!copied) throw notFound
      if (reason === 'wrong destination size') return { ...original, ContentLength: 4 }
      if (reason === 'lost content type') return { ...original, ContentType: 'text/plain' }
      if (reason === 'lost metadata') return { ...original, Metadata: {} }
      if (reason === 'wrong bytes' || reason === 'truncated stream')
        return { ...original, ETag: '"part"' }
      return original
    }
    if (command instanceof CopyObjectCommand) {
      copied = true
      if (reason === 'conditional copy failed') throw conflict
      if (reason === 'missing copy etag') return {}
      return {
        CopyObjectResult: {
          ETag: ['wrong copy etag', 'wrong bytes', 'truncated stream'].includes(reason)
            ? '"part"'
            : original.ETag,
        },
      }
    }
    if (command instanceof GetObjectTaggingCommand) {
      return reason === 'lost tags' && command.input.Key === input.key
        ? { TagSet: [{ Key: 'label', Value: 'original' }] }
        : {}
    }
    if (command instanceof GetObjectCommand) {
      const data = command.input.Key === input.key ? 'abc' : reason === 'wrong bytes' ? 'bad' : 'ab'
      return { Body: Readable.from([Buffer.from(data)]) }
    }
    throw Error('Unexpected command')
  })
  await expect(storage.move(input)).rejects.toThrow(GonjaError)
  expect(sent.some((command) => command instanceof DeleteObjectCommand)).toBe(false)
  if (reason === 'destination inaccessible' || reason === 'missing source etag')
    expect(copied).toBe(false)
})

it('copies a large object by byte range and aborts only the new upload on a late conflict', async () => {
  const max = 5 * 1024 ** 3
  const sent = mockSend((command) => {
    if (command instanceof HeadObjectCommand) {
      if (command.input.Key === input.destination) throw notFound
      return { ...original, ContentLength: max + 1 }
    }
    if (command instanceof GetObjectTaggingCommand) return { TagSet: [{ Key: 'label', Value: 'a b' }] }
    if (command instanceof CreateMultipartUploadCommand) return { UploadId: 'new' }
    if (command instanceof UploadPartCopyCommand) return { CopyPartResult: { ETag: '"part"' } }
    if (command instanceof CompleteMultipartUploadCommand) throw conflict
    if (command instanceof AbortMultipartUploadCommand) return {}
    throw Error('Unexpected command')
  })
  await expect(storage.move(input)).rejects.toMatchObject({ status: 409 })
  expect(sent.filter((c) => c instanceof CreateMultipartUploadCommand)[0].input).toMatchObject({
    Tagging: 'label=a%20b',
    Metadata: original.Metadata,
  })
  expect(
    sent.filter((c) => c instanceof UploadPartCopyCommand).map((c) => c.input.CopySourceRange),
  ).toEqual(['bytes=0-' + (max - 1), 'bytes=' + max + '-' + max])
  expect(sent.at(-2)).toMatchObject({ input: { IfNoneMatch: '*' } })
  expect(sent.at(-1)).toMatchObject({ input: { Key: input.destination, UploadId: 'new' } })
  expect(sent.some((c) => c instanceof DeleteObjectCommand)).toBe(false)
})

it('reports dangerous keys as per-object failures without making an S3 request for those paths', async () => {
  const sent = mockSend((command) => {
    if (command instanceof ListObjectsV2Command)
      return { Contents: [{ Key: 'from/../secret' }, { Key: 'from//other' }] }
    throw Error('Unexpected storage command')
  })
  const result = await storage.moveFolder({ ...loc, key: 'from/', destination: 'to/' })
  expect(sent).toHaveLength(1)
  expect(result.failures.map((f) => f.key)).toEqual(['from/../secret', 'from//other'])
  expect(result.moved).toEqual([])
})

it('sorts across provider pages and skips self markers, unsafe keys and unrelated prefixes', async () => {
  const row = (Key: string, ms: number) => ({ Key, Size: ms, ETag: 'a', LastModified: new Date(ms) })
  mockSend((command) => {
    if (!(command instanceof ListObjectsV2Command)) throw Error('Unexpected command')
    if (command.input.ContinuationToken === 'second')
      return { Contents: [row('p/new', 10), row('p/mid', 5)] }
    return {
      Contents: [row('p/', 100), row('p/old', 1), row('q/x', 30), row('p/../evil', 100)],
      IsTruncated: true,
      NextContinuationToken: 'second',
    }
  })
  const query = { ...loc, prefix: 'p/', sort: 'date', order: 'desc', limit: 2 } as const
  const page = await storage.list(query)
  expect(page.files.map((file) => file.key)).toEqual(['p/new', 'p/mid'])
  expect((await storage.list({ ...query, cursor: page.cursor })).files.map((file) => file.key)).toEqual([
    'p/old',
  ])
  await expect(storage.list({ ...query, cursor: 'bogus!' })).rejects.toMatchObject({
    code: 'INVALID_CURSOR',
  })
})

it('follows both multipart markers and filters uploads by prefix and age', async () => {
  const item = (Key: string, ms: number) => ({ Key, UploadId: 'id-' + Key, Initiated: new Date(ms) })
  const sent = mockSend((command) => {
    if (!(command instanceof ListMultipartUploadsCommand)) throw Error('Unexpected command')
    if (command.input.KeyMarker) return { Uploads: [item('p/old', 0)] }
    return {
      Uploads: [item('outside', 0), item('p/../unsafe', 0), item('p/recent', Date.now())],
      IsTruncated: true,
      NextKeyMarker: 'p/recent',
      NextUploadIdMarker: 'id-p/recent',
    }
  })
  const list = await storage.pending({ ...loc, prefix: 'p/', olderThanSeconds: 600 })
  expect(list.map((upload) => upload.key)).toEqual(['p/old'])
  expect(sent[1]).toMatchObject({ input: { KeyMarker: 'p/recent', UploadIdMarker: 'id-p/recent' } })
})

it('surfaces an unsupported policy API without leaking provider messages or mistaking it for a private bucket', async () => {
  mockSend(() => {
    throw Object.assign(new Error('secret details'), { name: 'NotImplemented' })
  })
  const failure = storage.policy(loc)
  await expect(failure).rejects.toMatchObject({ code: 'UNSUPPORTED', status: 501 })
  await expect(failure).rejects.not.toThrow(/secret/)
})

it('serializes conditional policy applications and rejects concurrent stale writes', async () => {
  let value: string | undefined
  const sent = mockSend((command) => {
    if (command instanceof GetBucketPolicyCommand) {
      if (!value) throw Object.assign(new Error('missing'), { name: 'NoSuchBucketPolicy' })
      return { Policy: value }
    }
    if (command instanceof PutBucketPolicyCommand) {
      value = command.input.Policy
      return {}
    }
    throw Error('Unexpected command')
  })
  const apply = { ...loc, revision: preview(null, null).revision, change: { preset: 'public' } as const }
  const settled = await Promise.allSettled([storage.applyPolicy(apply), storage.applyPolicy(apply)])
  expect(settled[0].status).toBe('fulfilled')
  expect(settled[1]).toMatchObject({ reason: { code: 'STALE_POLICY' } })
  expect(sent.filter((c) => c instanceof PutBucketPolicyCommand)).toHaveLength(1)
})

it('rejects overlapping mutations until a failed copy releases both keys', async () => {
  let rejectHead!: (error: Error) => void
  const pending = new Promise<never>((_, reject) => {
    rejectHead = reject
  })
  mockSend((command) => {
    if (command instanceof HeadObjectCommand) return pending
    if (command instanceof DeleteObjectCommand) return {}
    throw Error('Unexpected command')
  })
  const moving = storage.move(input)
  for (const key of [input.key, input.destination]) {
    await expect(storage.remove({ ...loc, key })).rejects.toMatchObject({ status: 409 })
  }
  rejectHead(notFound)
  await expect(moving).rejects.toMatchObject({ status: 404 })
  await expect(storage.remove(input)).resolves.toBeUndefined()
})

it('retains a folder entry replaced after its listing page was retrieved', async () => {
  const sent = mockSend((command) => {
    if (command instanceof ListObjectsV2Command)
      return { Contents: [{ Key: input.key, ETag: '"earlier"' }] }
    if (command instanceof HeadObjectCommand) return original
    throw Error('Unexpected command')
  })
  const result = await storage.moveFolder({ ...loc, key: 'from/', destination: 'to/' })
  expect(result).toEqual({
    moved: [],
    failures: [{ key: input.key, message: expect.stringMatching(/changed/) }],
  })
  expect(sent).toHaveLength(2)
})
