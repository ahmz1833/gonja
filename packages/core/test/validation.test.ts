import { filenames } from '../../../tests/fixtures/filenames.js'
import { describe, it, expect } from 'vitest'
import {
  createStorage,
  GonjaError,
  validateKey,
  validatePrefix,
  type Input,
  type Profile,
  type UploadPart,
} from '../src/index.js'

const profile: Profile = {
  id: 'qa',
  region: 'us-east-1',
  endpoint: 'https://s3.example.test',
  forcePathStyle: true,
  credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
  buckets: [{ name: 'assets', publicBaseUrl: 'https://cdn.example.test/media/' }],
}
const location = { profileId: 'qa', bucket: 'assets' }
const target = { ...location, key: 'folder/file.txt' }
const upload = { ...target, size: 1, contentType: 'text/plain', overwrite: true }
const multipart = { ...target, uploadId: 'example' }
const storage = createStorage([profile])

describe('key boundaries', () => {
  it('keeps legitimate characters, multi-byte names and empty root prefixes', () => {
    for (const key of ['folder/.env', filenames.validPath, 'a..b', 'a+b?#c', 'a/b/', '🍃'.repeat(256)]) {
      expect(() => validateKey(key)).not.toThrow()
    }
    expect(() => validateKey('', true)).not.toThrow()
    expect(() => validatePrefix('')).not.toThrow()
    expect(() => validatePrefix('path/')).not.toThrow()
    expect(() => validatePrefix('path')).toThrow(GonjaError)
  })
  it.each([
    '',
    '/',
    '/path',
    'x//y',
    'x//',
    'a/./b',
    'a/..',
    '../escape',
    'x/ /y',
    'a /b',
    ' a',
    'a\\b',
    'a\u0000b',
    'x\r\n',
    'x\u007f',
    'x\u0080',
    'a\u202eb',
    'bad\ud800',
    'x/%2e%2E/secret',
    '%2E./a',
    'x%2fy',
    'a%5Cb',
    'x%25252Fsecret',
    'x%00y',
    'x/%25%32%65%25%32%65/secret',
    'a/%252f/b',
    '🍃'.repeat(257),
  ])('rejects %j', (key) => {
    expect(() => validateKey(key)).toThrow(GonjaError)
  })
  it('requires full nonempty folder keys and disjoint source/destination prefixes', async () => {
    for (const key of ['', 'no-slash'])
      await expect(storage.folder({ ...target, key })).rejects.toThrow(GonjaError)
    for (const destination of ['a/b/', 'a/', 'a/b/sub/', 'no-slash']) {
      await expect(storage.moveFolder({ ...location, key: 'a/b/', destination })).rejects.toThrow(
        GonjaError,
      )
    }
    await expect(
      storage.moveFolder({ ...location, key: 'a/', destination: 'b/', after: 'other/x' }),
    ).rejects.toThrow(GonjaError)
    for (const destination of [target.key, 'a/', '../b']) {
      await expect(storage.move({ ...target, destination, overwrite: true })).rejects.toThrow(GonjaError)
    }
  })
})

it('validates profiles and refuses unconfigured targets before issuing requests', async () => {
  for (const profiles of [
    [],
    [profile, profile],
    [{ ...profile, id: '' }],
    [{ ...profile, presignEndpoint: 'https://user:secret@host/path' }],
    [{ ...profile, presignEndpoint: '/relative' }],
    [{ ...profile, presignEndpoint: 'https://host/?key=secret' }],
    [{ ...profile, buckets: [] }],
    [{ ...profile, buckets: [...profile.buckets, ...profile.buckets] }],
    [{ ...profile, endpoint: 'https://user:secret@host/path' }],
    [{ ...profile, credentials: { accessKeyId: 'a', secretAccessKey: '' } }],
    [{ ...profile, buckets: [{ name: 'foo/bar' }] }],
    [{ ...profile, buckets: [{ name: 'assets', publicBaseUrl: 'javascript:alert(1)' }] }],
    [{ ...profile, buckets: [{ name: 'assets', publicBaseUrl: 'https://example.org/?key=secret' }] }],
  ])
    expect(() => createStorage(profiles)).toThrow(GonjaError)
  await expect(storage.remove({ ...target, bucket: 'elsewhere' })).rejects.toMatchObject({ status: 404 })
  await expect(storage.stat({ ...target, profileId: '__proto__' })).rejects.toMatchObject({
    status: 404,
  })
})

it('encodes each public URL segment independently and leaves signed filenames injection-safe', async () => {
  const key = "one/two + ?#%!'.txt"
  expect((await storage.publicUrl({ ...location, key })).url).toBe(
    'https://cdn.example.test/media/one/two%20%2B%20%3F%23%25%21%27.txt',
  )
  const get = { ...target, ttlSeconds: 60, forceDownload: true, filename: filenames.quoted }
  const signed = new URL((await storage.signGet(get)).url)
  expect(signed.origin).toBe(profile.endpoint)
  expect(signed.searchParams.get('X-Amz-Expires')).toBe('60')
  expect(signed.searchParams.get('response-content-disposition')).toBe(
    'attachment; filename="a__.txt"; filename*=UTF-8\'\'a%22%D8%A8.txt',
  )
  for (const filename of ['a\r\nInjected: yes', 'path/name', '../x', 'bad\\path', '']) {
    await expect(storage.signGet({ ...get, filename })).rejects.toThrow(GonjaError)
  }
  for (const ttlSeconds of [0, 0.5, 604801, NaN])
    await expect(storage.signGet({ ...get, ttlSeconds })).rejects.toThrow(GonjaError)
})

it('binds size and MIME in a PUT signature and size only for parts', async () => {
  const put = await storage.signPut({ ...upload, contentType: 'text/plain; charset=utf-8' })
  const part = await storage.signPart({ ...multipart, partNumber: 10000, size: 5 * 1024 ** 3 })
  expect(new URL(put.url).searchParams.get('X-Amz-SignedHeaders')).toBe(
    'content-length;content-type;host',
  )
  expect(new URL(part.url).searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;host')
  expect(put.headers).toEqual({ 'Content-Type': 'text/plain; charset=utf-8' })
  expect(part.headers).toEqual({})
})

it('rejects invalid lengths, part numbers, manifests, header injection and non-boolean overwrite', async () => {
  for (const size of [-1, NaN, 0.5, 5 * 1024 ** 3 + 1])
    await expect(storage.signPut({ ...upload, size })).rejects.toThrow(GonjaError)
  await expect(storage.signPut({ ...upload, overwrite: 'true' as unknown as boolean })).rejects.toThrow(
    GonjaError,
  )
  for (const partNumber of [0, 1.2, 10001])
    await expect(storage.signPart({ ...multipart, size: 1, partNumber })).rejects.toThrow(GonjaError)
  for (const contentType of ['text', 'text/plain\nInjected: yes', '']) {
    await expect(storage.startMultipart({ ...upload, contentType })).rejects.toThrow(GonjaError)
  }
  const first = { partNumber: 1, etag: '"abc"' }
  const manifests: UploadPart[][] = [
    [],
    [first, first],
    [{ ...first, partNumber: 2 }],
    [first, { ...first, partNumber: 3 }],
    [{ ...first, etag: '' }],
    [{ ...first, etag: 'bad\nvalue' }],
  ]
  for (const parts of manifests)
    await expect(storage.finishMultipart({ ...multipart, parts })).rejects.toThrow(GonjaError)
  await expect(storage.abortMultipart({ ...multipart, uploadId: '' })).rejects.toThrow(GonjaError)
  await expect(storage.pending({ ...location, prefix: '', olderThanSeconds: -1 })).rejects.toThrow(
    GonjaError,
  )
})

it('validates the entire metadata and tag edit before starting any write', async () => {
  const invalid: Partial<Input<'edit'>>[] = [
    {},
    { contentType: 'plain' },
    { cacheControl: 'x\r\ny' },
    { metadata: { name: 'a\0b' } },
    { metadata: { 'a:b': 'value' } },
    { metadata: { Name: 'a', name: 'b' } },
    { metadata: { a: 'a'.repeat(2048) } },
    { tags: { 'aws:reserved': 'x' } },
    { tags: { a: 'invalid&tag' } },
    { tags: { a: 'x'.repeat(257) } },
    { tags: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [String(i), 'x'])) },
  ]
  for (const changes of invalid)
    await expect(storage.edit({ ...target, ...changes })).rejects.toMatchObject({ status: 400 })
})
