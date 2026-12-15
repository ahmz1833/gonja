import { filenames } from '../../../tests/fixtures/filenames.js'
import { randomUUID } from 'node:crypto'
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { afterAll, expect, it } from 'vitest'
import { createStorage, type Multipart, type SignedPut, type Target } from '../src/index.js'

const endpoint = 'http://127.0.0.1:19000'
const config = {
  endpoint,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: 'gonja-local', secretAccessKey: 'gonja-local-secret' },
}
const client = new S3Client(config)
const id = randomUUID()
const root = 'core-' + id + '/'
const privateLocation = { profileId: 'local', bucket: 'private-vault' }
const publicLocation = { profileId: 'local', bucket: 'public-assets' }
const isolated = { profileId: 'local', bucket: 'gonja-policy-' + id }
const storage = createStorage([
  {
    ...config,
    id: 'local',
    buckets: [
      { name: privateLocation.bucket },
      { name: publicLocation.bucket, publicBaseUrl: endpoint + '/public-assets/' },
      { name: isolated.bucket, publicBaseUrl: endpoint + '/' + isolated.bucket },
    ],
  },
])
const target = (name: string): Target => ({ ...privateLocation, key: root + name })
const text = { contentType: 'text/plain', size: 3 }
const origin = 'http://127.0.0.1:4310'

async function put(signed: SignedPut, body: string | Blob) {
  const response = await fetch(signed.url, {
    method: 'PUT',
    headers: { Origin: origin, ...signed.headers },
    body,
  })
  expect(response.status, await response.text()).toBe(200)
  expect(response.headers.get('access-control-expose-headers')).toMatch(/\betag\b/i)
  const etag = response.headers.get('etag')
  expect(etag).toBeTruthy()
  return etag!
}
async function seed(object: Target, body = 'abc') {
  await client.send(
    new PutObjectCommand({
      Bucket: object.bucket,
      Key: object.key,
      Body: body,
      ContentType: 'text/plain',
    }),
  )
}
async function read(object: Target) {
  const { url } = await storage.signGet({ ...object, ttlSeconds: 60 })
  const result = await fetch(url)
  expect(result.status).toBe(200)
  return result.text()
}

async function clean(Bucket: string, Prefix: string) {
  const { Contents } = await client.send(new ListObjectsV2Command({ Bucket, Prefix }))
  if (Contents?.length)
    await client.send(
      new DeleteObjectsCommand({
        Bucket,
        Delete: { Objects: Contents.map(({ Key }) => ({ Key })) },
      }),
    )
}
afterAll(async () => {
  for (const upload of await storage.pending({ ...privateLocation, prefix: root }))
    await storage.abortMultipart(upload)
  await clean(privateLocation.bucket, root)
  await clean(publicLocation.bucket, 'public/' + root)
  client.destroy()
})

it('uses browser PUT headers, guards a replay and permits explicit replacement', async () => {
  const object = target('put.txt')
  const signed = await storage.signPut({ ...object, ...text })
  expect(signed.url).not.toMatch(/checksum/i)
  const etag = await put(signed, new Blob(['abc'], { type: 'text/plain' }))
  expect(await storage.stat(object)).toMatchObject({ ...object, ...text, etag, tags: {}, metadata: {} })
  const replay = await fetch(signed.url, { method: 'PUT', headers: signed.headers, body: 'xyz' })
  expect(replay.status).toBe(412)
  await replay.body?.cancel()
  await expect(storage.signPut({ ...object, ...text })).rejects.toMatchObject({ status: 409 })
  await expect(storage.startMultipart({ ...object, ...text })).rejects.toMatchObject({ status: 409 })
  expect(await read(object)).toBe('abc')
  await put(await storage.signPut({ ...object, ...text, overwrite: true }), 'xyz')
  expect(await read(object)).toBe('xyz')
  await storage.remove(object)
  await expect(storage.stat(object)).rejects.toMatchObject({ status: 404 })
  await storage.remove(object)
})

it('round-trips browser signatures on localhost with server-side access on 127.0.0.1', async () => {
  const presignEndpoint = 'http://localhost:19000'
  const split = createStorage([
    {
      ...config,
      presignEndpoint,
      id: privateLocation.profileId,
      buckets: [{ name: privateLocation.bucket }],
    },
  ])
  const object = target('split.txt')
  const signed = await split.signPut({ ...object, ...text })
  expect(new URL(signed.url).origin).toBe(presignEndpoint)
  const etag = await put(signed, 'abc')
  expect(await split.stat(object)).toMatchObject({ ...object, ...text, etag })
  const { url } = await split.signGet({ ...object, ttlSeconds: 60 })
  expect(new URL(url).origin).toBe(presignEndpoint)
  const response = await fetch(url)
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('abc')
})

it('presigns an empty object without an SDK checksum', async () => {
  const object = target('empty')
  await put(await storage.signPut({ ...object, ...text, size: 0 }), new Blob([]))
  expect((await storage.stat(object)).size).toBe(0)
})

it('round-trips a public URL, encoded copy source and a UTF-8 attachment name', async () => {
  const name = filenames.reserved
  const object = { ...publicLocation, key: 'public/' + root + name }
  await seed(object)
  const { url } = await storage.publicUrl(object)
  expect((await storage.stat(object)).publicUrl).toBe(url)
  expect(await (await fetch(url)).text()).toBe('abc')
  const link = await storage.signGet({
    ...object,
    ttlSeconds: 30,
    forceDownload: true,
    filename: filenames.attachment,
  })
  const response = await fetch(link.url)
  expect(response.headers.get('content-disposition')).toContain('attachment; filename=')
  expect(response.headers.get('content-disposition')).toContain(
    "filename*=UTF-8''" + encodeURIComponent(filenames.attachment),
  )
  expect(await response.text()).toBe('abc')
  const destination = 'public/' + root + filenames.nested
  const moved = await storage.move({ ...object, destination })
  expect(moved.key).toBe(destination)
  expect(await read(moved)).toBe('abc')
  await expect(storage.stat(object)).rejects.toMatchObject({ status: 404 })
  await expect(storage.publicUrl(target('x'))).rejects.toMatchObject({ code: 'NO_PUBLIC_URL' })
})

it('preserves system headers and omitted fields, and replaces and clears tags and metadata', async () => {
  const object = target('edit.txt')
  const id = { Bucket: object.bucket, Key: object.key }
  await client.send(
    new PutObjectCommand({
      ...id,
      Body: 'abc',
      ContentType: 'text/plain',
      ContentDisposition: 'attachment',
      ContentLanguage: 'en',
      CacheControl: 'private',
      Metadata: { a: '1' },
    }),
  )
  const withTags = await storage.edit({ ...object, tags: { project: 'two words' } })
  expect(withTags).toMatchObject({
    metadata: { a: '1' },
    cacheControl: 'private',
    tags: { project: 'two words' },
  })
  const changed = await storage.edit({
    ...object,
    metadata: { Stage: 'final' },
    contentType: 'text/markdown',
  })
  expect(changed).toMatchObject({
    metadata: { stage: 'final' },
    tags: withTags.tags,
    cacheControl: 'private',
    contentType: 'text/markdown',
  })
  const updated = await storage.edit({
    ...object,
    tags: { label: 'two words' },
    cacheControl: 'max-age=60',
  })
  expect(updated).toMatchObject({
    tags: { label: 'two words' },
    metadata: changed.metadata,
    cacheControl: 'max-age=60',
  })
  const moved = await storage.move({ ...object, destination: root + 'edited.txt' })
  expect(await storage.stat(moved)).toMatchObject({
    metadata: updated.metadata,
    tags: updated.tags,
    cacheControl: 'max-age=60',
  })
  expect(await client.send(new HeadObjectCommand({ ...id, Key: moved.key }))).toMatchObject({
    ContentLanguage: 'en',
    ContentDisposition: 'attachment',
  })
  expect((await storage.edit({ ...moved, tags: {} })).tags).toEqual({})
  expect((await storage.edit({ ...moved, metadata: {} })).metadata).toEqual({})
  expect(await read(moved)).toBe('abc')
})

it('preserves source and destination on collision and overwrites only on request', async () => {
  const a = target('move/a'),
    b = target('move/b')
  await seed(a, 'first')
  await seed(b, 'second')
  await expect(storage.move({ ...a, destination: b.key })).rejects.toMatchObject({ status: 409 })
  expect(await read(a)).toBe('first')
  expect(await read(b)).toBe('second')
  expect((await storage.move({ ...a, destination: b.key, overwrite: true })).key).toBe(b.key)
  await expect(storage.stat(a)).rejects.toMatchObject({ status: 404 })
  expect(await read(b)).toBe('first')
})

it('paginates mixed entries, scopes search, and sorts across pages with stable ties', async () => {
  const folder = target('list/')
  const prefix = folder.key
  await storage.folder(folder)
  await expect(storage.folder(folder)).rejects.toMatchObject({ status: 409 })
  await storage.folder(target('list/Album/'))
  await seed(target('list/Album/hidden.txt'))
  await seed(target('list/a.txt'), 'a')
  await seed(target('list/b.txt'), 'bbb')
  await seed(target('list/c.bin'), 'ccc')
  await seed(target('list/virtual/nested.txt'))
  const query = { ...privateLocation, prefix, limit: 2 }
  const page = await storage.list(query)
  expect(page.folders).toEqual([prefix + 'Album/'])
  expect(page.files.map((f) => f.key)).toEqual([prefix + 'a.txt'])
  const next = await storage.list({ ...query, cursor: page.cursor })
  expect(next.files.map((f) => f.key)).toEqual([prefix + 'b.txt', prefix + 'c.bin'])
  const last = await storage.list({ ...query, cursor: next.cursor })
  expect(last).toEqual({ folders: [prefix + 'virtual/'], files: [] })
  await expect(storage.list({ ...query, cursor: page.cursor, order: 'desc' })).rejects.toMatchObject({
    code: 'INVALID_CURSOR',
  })
  const search = await storage.list({ ...query, search: '.TXT', sort: 'size', order: 'desc' })
  expect(search.files.map((f) => f.key)).toEqual([prefix + 'b.txt', prefix + 'a.txt'])
  expect(search.cursor).toBeUndefined()
  expect((await storage.list({ ...query, search: 'al' })).folders).toEqual([
    prefix + 'Album/',
    prefix + 'virtual/',
  ])
  const sizes = { ...query, sort: 'size', order: 'desc' } as const
  const start = await storage.list(sizes)
  const second = await storage.list({ ...sizes, cursor: start.cursor })
  expect(second.files.map((f) => f.key)).toEqual([prefix + 'c.bin', prefix + 'b.txt'])
  expect((await storage.list({ ...sizes, cursor: second.cursor })).files.map((f) => f.size)).toEqual([1])
  await storage.remove(folder)
  expect((await storage.list({ ...query, sort: 'date', limit: 10 })).files).toHaveLength(3)
})

it('resumes a partial folder move after a collision and includes the marker and nested files', async () => {
  const folder = target('old/')
  const destination = root + 'new/'
  await storage.folder(folder)
  for (const key of ['old/a', 'old/b', 'old/sub/c']) await seed(target(key))
  await seed(target('new/a'), 'keep')
  const query = { ...folder, destination, limit: 2 }
  const first = await storage.moveFolder(query)
  expect(first.moved).toEqual([destination])
  expect(first.failures).toEqual([{ key: folder.key + 'a', message: expect.any(String) }])
  expect(first.nextAfter).toBe(folder.key + 'a')
  const second = await storage.moveFolder({ ...query, after: first.nextAfter })
  expect(second).toEqual({ moved: [destination + 'b', destination + 'sub/c'], failures: [] })
  expect(await read(target('new/a'))).toBe('keep')
  expect(await read(target('old/a'))).toBe('abc')
  expect(await read(target('new/sub/c'))).toBe('abc')
  await expect(storage.stat(target('old/sub/c'))).rejects.toMatchObject({ status: 404 })
  expect(await storage.moveFolder({ ...query, after: folder.key + 'a' })).toEqual({
    moved: [],
    failures: [],
  })
})

async function part(upload: Multipart, partNumber: number, body: Blob) {
  const signed = await storage.signPart({ ...upload, partNumber, size: body.size })
  expect(signed.url).not.toMatch(/checksum/i)
  return { partNumber, etag: await put(signed, body) }
}

it('uploads two parts, returns a verified asset and safely moves a multipart source', async () => {
  const object = target('parts.bin')
  const size = 5 * 1024 ** 2 + 3
  const input = { ...object, size, contentType: 'application/octet-stream' }
  const upload = { ...object, ...(await storage.startMultipart(input)) }
  const parts = [
    await part(upload, 1, new Blob([new Uint8Array(size - 3).fill(65)])),
    await part(upload, 2, new Blob(['end'])),
  ]
  const complete = await storage.finishMultipart({ ...upload, parts })
  expect(complete).toMatchObject({ ...input, etag: expect.stringMatching(/-2"?$/) })
  const moved = await storage.move({ ...object, destination: root + 'moved.bin' })
  expect(moved.size).toBe(size)
  const contents = await read(moved)
  expect(contents.length).toBe(size)
  expect(contents.endsWith('AAAend')).toBe(true)
  await expect(storage.stat(object)).rejects.toMatchObject({ status: 404 })
})

it('checks for a new collision at completion, lists orphaned uploads by age and aborts them', async () => {
  const object = target('pending/u')
  const upload = { ...object, ...(await storage.startMultipart({ ...object, ...text })) }
  const parts = [await part(upload, 1, new Blob(['abc']))]
  await seed(object, 'untouched')
  await expect(storage.finishMultipart({ ...upload, parts })).rejects.toMatchObject({ status: 409 })
  expect(await read(object)).toBe('untouched')
  const scope = { ...privateLocation, prefix: root + 'pending/' }
  expect(await storage.pending(scope)).toEqual([{ ...upload, initiated: expect.any(String) }])
  expect(await storage.pending({ ...scope, olderThanSeconds: 3600 })).toEqual([])
  await storage.abortMultipart(upload)
  expect(await storage.pending(scope)).toEqual([])
})

it('previews, applies and checks policy revisions in a dedicated disposable bucket', async () => {
  const Bucket = isolated.bucket
  await client.send(new CreateBucketCommand({ Bucket }))
  try {
    const a = { ...isolated, key: 'images/a.txt' },
      b = { ...isolated, key: 'private/b.txt' }
    await seed(a)
    await seed(b)
    const anonymous = async (obj: Target) =>
      (await fetch((await storage.publicUrl(obj)).url, { method: 'HEAD' })).status
    expect(await storage.policy(isolated)).toEqual({ policy: null })
    const request = { ...isolated, change: { preset: 'prefix', prefix: 'images/' } as const }
    const change = await storage.previewPolicy(request)
    expect(change.before).toBeNull()
    expect(change.diff).toContain('images/*')
    expect(await anonymous(a)).toBe(403)
    expect(await storage.applyPolicy({ ...request, revision: change.revision })).toEqual(change)
    expect(await anonymous(a)).toBe(200)
    expect(await anonymous(b)).toBe(403)
    await expect(storage.applyPolicy({ ...request, revision: change.revision })).rejects.toMatchObject({
      status: 409,
    })
    const all = await storage.previewPolicy({ ...isolated, change: { preset: 'public' } })
    await storage.applyPolicy({
      ...isolated,
      change: { preset: 'custom', policy: all.after },
      revision: all.revision,
    })
    expect(await anonymous(b)).toBe(200)
    const clear = await storage.previewPolicy({ ...isolated, change: { preset: 'private' } })
    await storage.applyPolicy({ ...isolated, change: { preset: 'private' }, revision: clear.revision })
    expect(await anonymous(a)).toBe(403)
    expect(await storage.policy(isolated)).toEqual({ policy: null })
  } finally {
    await clean(Bucket, '')
    await client.send(new DeleteBucketCommand({ Bucket }))
  }
})

it('keeps the losing source when two writers race for the same destination', async () => {
  const a = target('race/one'),
    b = target('race/two'),
    dest = target('race/winner')
  await Promise.all([seed(a, 'first'), seed(b, 'other')])
  const other = createStorage([{ ...config, id: 'local', buckets: [{ name: privateLocation.bucket }] }])
  const results = await Promise.allSettled([
    storage.move({ ...a, destination: dest.key }),
    other.move({ ...b, destination: dest.key }),
  ])
  expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
  const lost = results.findIndex((item) => item.status === 'rejected')
  expect(results[lost]).toMatchObject({ reason: { status: 409 } })
  expect(await read(dest)).toBe(lost === 0 ? 'other' : 'first')
  expect(await read(lost === 0 ? a : b)).toBe(lost === 0 ? 'first' : 'other')
  expect(await storage.pending({ ...privateLocation, prefix: root + 'race/' })).toEqual([])
})
