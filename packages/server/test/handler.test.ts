import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GonjaError,
  permissions,
  type Action,
  type Actor,
  type Input,
  type Output,
  type Profile,
  type StorageService,
  type Target,
} from '@gonja/core/contracts'
import { createHandler, createMemoryStore, createShareHandler, type ServerConfig } from '../src/index.js'

const base = 'https://app.example/api/gonja'
const profiles: Profile[] = [
  {
    id: 'main',
    label: 'Assets',
    region: 'us-east-1',
    endpoint: 'https://internal.example',
    presignEndpoint: 'https://files.example',
    credentials: { accessKeyId: 'secret-id', secretAccessKey: 'secret-value' },
    buckets: [{ name: 'assets', publicBaseUrl: 'https://cdn.example' }, { name: 'documents' }],
  },
  { id: 'other', region: 'us-east-1', buckets: [{ name: 'assets' }] },
]
const location = { profileId: 'main', bucket: 'assets' }
const scoped = { ...location, prefix: 'team/' }
const target = { ...location, key: 'team/file.txt' }
const folder = { ...location, key: 'team/old/' }
const upload = { ...target, size: 42, contentType: 'text/plain' }
const multipart = { ...target, uploadId: 'some-upload' }
const admin: Actor = { id: 'creator', permissions }
const editor: Actor = { ...admin, allowedBuckets: [location], allowedPrefixes: ['team/'] }
const signedUrl = 'https://s3.example/file?signature=private'
const operations = {
  list: scoped,
  stat: target,
  folder,
  remove: target,
  edit: { ...target, tags: { label: 'test' } },
  move: { ...target, destination: 'team/new.txt' },
  moveFolder: { ...folder, destination: 'team/new/' },
  signPut: upload,
  startMultipart: upload,
  signPart: { ...multipart, partNumber: 1, size: 42 },
  finishMultipart: { ...multipart, parts: [{ partNumber: 1, etag: 'etag' }] },
  abortMultipart: multipart,
  pending: scoped,
  publicUrl: target,
  signGet: { ...target, ttlSeconds: 300 },
  preview: target,
  confirmUpload: target,
  createShare: { ...target, ttlSeconds: 3600, forceDownload: true },
  shares: scoped,
  audit: scoped,
  policy: location,
  previewPolicy: { ...location, change: { preset: 'private' } },
  applyPolicy: { ...location, change: { preset: 'private' }, revision: 'revision' },
} satisfies { [K in Exclude<Action, 'session' | 'revokeShare'>]: Input<K> }

function setup(options: Partial<ServerConfig> = {}) {
  const stat = vi.fn(async (target: Target) => ({
    ...target,
    etag: 'etag',
    size: 42,
    lastModified: '2026-01-01T00:00:00Z',
    metadata: { confidential: 'metadata' },
    tags: { confidential: 'tags' },
  }))
  const signGet = vi.fn<StorageService['signGet']>(async () => ({ url: signedUrl }))
  const abortMultipart = vi.fn(async () => {})
  const remove = vi.fn(async () => {})
  const pending = vi.fn(async () => [])
  const storage = { stat, signGet, abortMultipart, remove, pending } as unknown as StorageService
  const store = options.store ?? createMemoryStore()
  const config: ServerConfig = {
    profiles,
    storage,
    store,
    resolveActor: async () => admin,
    shareBaseUrl: base + '/s',
    ...options,
  }
  const handle = createHandler(config)
  const post = (action: string, input: unknown) =>
    handle(
      new Request(base + '/' + action, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(input),
      }),
    )
  const get = (url: string) => handle(new Request(url))
  const grant = async (overrides: Partial<Input<'createShare'>> = {}) => {
    const response = await post('createShare', { ...operations.createShare, ...overrides })
    expect(response.status).toBe(200)
    return (await response.json()) as Output<'createShare'>
  }
  return { config, handle, post, get, grant, store, stat, signGet, remove, abortMultipart, pending }
}

afterEach(() => vi.useRealTimers())

describe('Web Request boundary', () => {
  it('pages shares and audit events with timestamp ties while new events arrive', async () => {
    vi.useFakeTimers()
    const { post, grant } = setup()
    await grant()
    await grant()
    await grant()
    const shares = (await (await post('shares', { ...scoped, limit: 2 })).json()) as Output<'shares'>
    const { token: id, createdAt: at } = shares[1]
    const rest = (await (
      await post('shares', { ...scoped, before: { at, id } })
    ).json()) as Output<'shares'>
    expect(rest).toHaveLength(1)
    expect(new Set([...shares, ...rest].map((s) => s.token)).size).toBe(3)
    const first = (await (await post('audit', { ...scoped, limit: 2 })).json()) as Output<'audit'>
    vi.advanceTimersByTime(10)
    await grant()
    const before = { at: first[1].at, id: first[1].id }
    const older = (await (await post('audit', { ...scoped, before })).json()) as Output<'audit'>
    const union = [...first, ...older]
    expect(union.filter((e) => e.action === 'createShare')).toHaveLength(3)
    expect(new Set(union.map((e) => e.id)).size).toBe(union.length)
    expect((await post('audit', { ...scoped, before: { at: 'invalid', id } })).status).toBe(400)
  })

  it('requires authenticated JSON POSTs on exact action routes', async () => {
    const { post, get, handle } = setup()
    expect((await get(base + '/session')).headers.get('Allow')).toBe('POST')
    expect((await get(base + '/session')).status).toBe(405)
    expect((await post('s/token', {})).status).toBe(405)
    for (const path of ['/__proto__', '/constructor', '/session/', '/s/bad', 'more/session']) {
      expect((await get(base + path)).status).toBe(404)
    }
    expect((await handle(new Request(base + '/session', { method: 'POST', body: '{}' }))).status).toBe(
      415,
    )
    const unauthenticated = setup({ resolveActor: async () => null })
    expect((await unauthenticated.post('session', {})).status).toBe(401)
    expect((await unauthenticated.post('stat', target)).status).toBe(401)
  })

  it('supports a custom mount and a trusted external URL without deriving links from request headers', async () => {
    const { handle } = setup({ basePath: '/files/', shareBaseUrl: 'https://proxy.example/files/s/' })
    const response = await handle(
      new Request('https://untrusted.example/files/createShare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(operations.createShare),
      }),
    )
    expect((await response.json()).url).toMatch(/^https:\/\/proxy\.example\/files\/s\/[\w-]{32}$/)
    for (const value of [
      'foo',
      'ftp://cdn.example',
      'https://u:p@host',
      'https://host/x?key=y',
      '//cdn.example',
      '/s?foo',
      '/s#fragment',
      '/\\host',
      '/s path',
    ]) {
      expect(() => setup({ shareBaseUrl: value })).toThrow()
    }
    expect(() => setup({ maxPresignTtlSeconds: 604_801 })).toThrow()
  })

  it('bounds an untrusted Content-Length and counts streamed bytes including split UTF-8', async () => {
    const { handle } = setup({ maxBodyBytes: 4 })
    const headers = { 'content-type': 'application/json' }
    const tooLong = new Request(base + '/session', {
      method: 'POST',
      headers: { ...headers, 'content-length': '1000' },
      body: '{}',
    })
    expect((await handle(tooLong)).status).toBe(413)
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([34, 240, 159]))
        controller.enqueue(new Uint8Array([152, 128, 34]))
        controller.close()
      },
    })
    const request = new Request(base + '/session', {
      method: 'POST',
      headers: { ...headers, 'content-length': '1' },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    expect((await handle(request)).status).toBe(413)
  })

  it('rejects malformed JSON, dangerous keys, deep nesting and invalid scalar values before dispatch', async () => {
    const { handle, post, signGet } = setup()
    for (const body of [
      '{',
      'null',
      '[]',
      '{"a":1e999}',
      '{"__proto__":{"x":1}}',
      '['.repeat(100) + ']'.repeat(100),
      new Uint8Array([0xff]),
    ]) {
      const response = await handle(
        new Request(base + '/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        }),
      )
      expect(response.status).toBe(400)
    }
    for (const extra of [
      { ttlSeconds: false },
      { ttlSeconds: 1.5 },
      { ttlSeconds: -1 },
      { filename: 'x\ny' },
      { key: 'team/\ud800' },
      { forceDownload: 'yes' },
      { actor: admin },
      { key: 'team/%2e%2e/private' },
    ]) {
      expect((await post('signGet', { ...operations.signGet, ...extra })).status).toBe(400)
    }
    expect((await post('edit', { ...target, metadata: { constructor: 'value' } })).status).toBe(400)
    expect(
      (
        await post('applyPolicy', {
          ...location,
          change: { preset: 'prefix', prefix: 'invalid' },
          revision: 'old',
        })
      ).status,
    ).toBe(400)
    expect((await post('finishMultipart', { ...multipart, parts: [] })).status).toBe(400)
    expect(signGet).not.toHaveBeenCalled()
  })

  it('projects only public principal and profile fields and only effective permissions', async () => {
    const { post } = setup({
      resolveActor: async () => ({ ...editor, password: 'secret-host' }),
      maxPresignTtlSeconds: 300,
    })
    const response = await post('session', {})
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    const session = (await response.json()) as Output<'session'>
    expect(session.profiles).toEqual([
      { id: 'main', label: 'Assets', buckets: [profiles[0].buckets[0]] },
    ])
    expect(session.maxPresignTtlSeconds).toBe(300)
    expect(session.actor.allowedPrefixes).toEqual(['team/'])
    expect(JSON.stringify(session)).not.toMatch(/secret|internal|policy:|upload:cleanup/)
  })

  it('exposes safe storage errors only, including when the diagnostics hook fails', async () => {
    const onError = vi.fn(() => {
      throw new Error('private diagnostics')
    })
    const { post, stat, store } = setup({ onError })
    const failure = new Error('database password')
    stat.mockRejectedValueOnce(failure)
    const response = await post('stat', target)
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('password')
    expect(onError).toHaveBeenCalledWith(failure)
    stat.mockRejectedValueOnce(
      new GonjaError('CONFLICT', 'The object changed.', 409, { cause: failure }),
    )
    expect(await (await post('stat', target)).json()).toEqual({
      error: { code: 'CONFLICT', message: 'The object changed.' },
    })
    const audit = await store.listAudit(location, '', 5)
    expect(audit.map((event) => event.success)).toEqual([false, false])
    expect(JSON.stringify(audit)).not.toContain('password')
  })
})

describe('server-side permission and scope checks', () => {
  it.each(Object.entries(operations))(
    'enforces permissions, bucket pairs and source scope on %s',
    async (action, input) => {
      let actor: Actor = { ...admin, permissions: [] }
      const guard = vi.fn(() => true)
      const { post } = setup({ resolveActor: async () => actor, guard })
      expect((await post(action, input)).status).toBe(403)
      actor = { ...admin, allowedBuckets: [location] }
      for (const override of [
        { profileId: 'other' },
        { profileId: 'missing' },
        { bucket: 'documents' },
        { bucket: 'missing' },
      ]) {
        expect((await post(action, { ...input, ...override })).status).toBe(403)
      }
      actor = { ...editor, allowedPrefixes: ['team-other/'] }
      expect((await post(action, input)).status).toBe(403)
      expect(guard).not.toHaveBeenCalled()
    },
  )

  it('fails closed for empty allow lists and checks the destination and folder cursor independently', async () => {
    let actor = editor
    const { post } = setup({ resolveActor: async () => actor })
    expect((await post('move', { ...target, destination: 'team-old/renamed' })).status).toBe(403)
    expect((await post('moveFolder', { ...folder, destination: 'outside/' })).status).toBe(403)
    expect((await post('moveFolder', { ...operations.moveFolder, after: 'outside/file' })).status).toBe(
      403,
    )
    expect(
      (await post('moveFolder', { ...operations.moveFolder, after: 'team/other/file' })).status,
    ).toBe(400)
    expect((await post('list', { ...location, prefix: '' })).status).toBe(403)
    for (const restriction of [{ allowedPrefixes: [] }, { allowedBuckets: [] }]) {
      actor = { ...admin, ...restriction }
      expect((await post('stat', target)).status).toBe(403)
      expect((await (await post('session', {})).json()).profiles).toEqual([])
    }
  })

  it('allows hosts to narrow access and hides out-of-scope destinations in scoped audits', async () => {
    let actor = admin
    const guard = vi.fn<NonNullable<ServerConfig['guard']>>(async ({ action }) => action !== 'remove')
    const { post, remove, store } = setup({ resolveActor: async () => actor, guard })
    expect((await post('remove', target)).status).toBe(403)
    expect(remove).not.toHaveBeenCalled()
    await store.audit({
      ...target,
      id: 'event',
      at: new Date().toISOString(),
      actorId: 'a',
      action: 'move',
      success: true,
      detail: { destination: 'private/file' },
    })
    actor = editor
    const events = await (await post('audit', scoped)).json()
    expect(JSON.stringify(events)).not.toContain('private/file')
    expect(events).toContainEqual(expect.objectContaining({ action: 'remove', success: false }))
  })

  it('isolates an already authorized input from mutations in a host guard', async () => {
    const { post, stat } = setup({
      resolveActor: async () => editor,
      guard: (context) => {
        if (context.action === 'stat') context.input.key = 'outside/team'
        return true
      },
    })
    expect((await post('stat', target)).status).toBe(200)
    expect(stat).toHaveBeenCalledWith(target)
  })

  it('separates previews from presigns and upload confirmation from metadata reads', async () => {
    let actor: Actor = { ...editor, permissions: ['object:read'] }
    const { post, signGet } = setup({ resolveActor: async () => actor, maxPresignTtlSeconds: 20 })
    expect((await post('preview', target)).status).toBe(200)
    expect(signGet).toHaveBeenCalledWith({ ...target, ttlSeconds: 20 })
    expect((await post('signGet', { ...target, ttlSeconds: 10 })).status).toBe(403)
    actor = { ...editor, permissions: ['object:upload'] }
    expect((await post('stat', target)).status).toBe(403)
    const result = await post('confirmUpload', target)
    expect(result.status).toBe(200)
    expect(await result.text()).not.toMatch(/metadata|tags|confidential/)
    actor = admin
    expect((await post('signGet', { ...target, ttlSeconds: 21 })).status).toBe(400)
    expect((await post('signGet', { ...target, ttlSeconds: 20 })).status).toBe(200)
  })

  it('allows upload cancellation within scope but reserves cleanup for unscoped administrators', async () => {
    let actor: Actor = { ...editor, permissions: ['object:upload'] }
    const { post, abortMultipart, pending } = setup({ resolveActor: async () => actor })
    expect((await post('pending', scoped)).status).toBe(403)
    expect(await (await post('abortMultipart', multipart)).json()).toBeNull()
    actor = { ...editor, permissions: ['upload:cleanup'] }
    expect((await post('pending', scoped)).status).toBe(403)
    expect((await post('abortMultipart', multipart)).status).toBe(403)
    actor = { ...admin, permissions: ['upload:cleanup'] }
    expect((await post('pending', scoped)).status).toBe(200)
    expect((await post('abortMultipart', multipart)).status).toBe(200)
    expect(pending).toHaveBeenCalledOnce()
    expect(abortMultipart).toHaveBeenCalledTimes(2)
  })
})

describe('share mounts', () => {
  it.each([
    [undefined, '/api/gonja/s'],
    ['/s/', '/s'],
    ['/', ''],
    ['https://files.example/download/', 'https://files.example/download'],
  ])('builds grants and listings with shareBaseUrl %s', async (shareBaseUrl, expected) => {
    const { grant, post, get } = setup({ shareBaseUrl })
    const share = await grant()
    expect(share.url).toBe(expected + '/' + share.token)
    expect(await (await post('shares', scoped)).json()).toEqual([share])
    expect((await get(base + '/s/' + share.token)).status).toBe(302)
  })

  it('accepts Request subclasses and ignores route params when dispatching API actions', async () => {
    class NextRequest extends Request {}
    const { handle } = setup({ basePath: '/assets/', shareBaseUrl: undefined })
    const request = new NextRequest('https://host.example/assets/createShare', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(operations.createShare),
    })
    const response = await handle(request, { params: Promise.resolve({ action: ['session'] }) })
    const share = await response.json()
    expect(share.url).toBe('/assets/s/' + share.token)
    expect((await handle(new NextRequest(new URL(share.url, request.url)))).status).toBe(302)
    expect((await handle(new NextRequest(base + '/s/' + share.token))).status).toBe(404)
  })

  it('redeems via params, the last path segment or the handler method against the same quota', async () => {
    class NextRequest extends Request {}
    const { handle, config, grant } = setup({ shareBaseUrl: '/s' })
    const { token } = await grant({ maxDownloads: 4 })
    const mounted = createShareHandler(handle)
    const request = new NextRequest('https://host.example/s/ignored')
    const path = new NextRequest('https://host.example/s/' + token + '//?token=ignored')
    for (const response of [
      await mounted(request, { params: Promise.resolve({ token }) }),
      await mounted(request, { params: { token: [token, 'ignored'] } }),
      await createShareHandler(config)(path),
      await handle.redeemShare(request, token),
    ]) {
      expect(response.status).toBe(302)
      expect(response.headers.get('Location')).toBe(signedUrl)
    }
    expect((await mounted(path, { params: {} })).status).toBe(410)
    expect((await handle(new Request(base + '/s/' + token))).status).toBe(410)
    expect((await mounted(request)).status).toBe(404)
  })

  it('requires GET on both share entry points without spending a download', async () => {
    const { handle, grant, signGet } = setup()
    const { token, url } = await grant({ maxDownloads: 1 })
    const mounted = createShareHandler(handle)
    for (const method of ['HEAD', 'POST', 'DELETE']) {
      const request = new Request(url, { method })
      for (const response of [
        await mounted(request),
        await handle.redeemShare(request, token),
        await handle(request),
      ]) {
        expect(response.status).toBe(405)
        expect(response.headers.get('Allow')).toBe('GET')
      }
    }
    expect(signGet).not.toHaveBeenCalled()
    expect((await mounted(new Request(url))).status).toBe(302)
  })
})

describe('revocable share links', () => {
  it('filters oversized host results by location and prefix and omits private columns', async () => {
    const { grant, store, post } = setup({ resolveActor: async () => editor })
    const share = await grant()
    const row = { ...share, secret: 'host-only column' }
    vi.spyOn(store, 'listShares').mockResolvedValue([
      { ...row, profileId: 'other' },
      { ...row, bucket: 'documents' },
      { ...row, key: 'private/file' },
      row,
      row,
    ])
    expect(await (await post('shares', { ...scoped, limit: 1 })).json()).toEqual([share])
  })

  it('redeems anonymously, enforces a concurrent quota and omits the token from audit records', async () => {
    const resolveActor = vi.fn(async () => editor)
    const { post, get, grant, store, signGet } = setup({ resolveActor, maxPresignTtlSeconds: 25 })
    const share = await grant({ maxDownloads: 2 })
    expect(share.url).toBe(base + '/s/' + share.token)
    expect(share.token).toMatch(/^[\w-]{32}$/)
    expect(await (await post('shares', scoped)).json()).toEqual([share])
    const responses = await Promise.all(Array.from({ length: 10 }, () => get(share.url)))
    expect(resolveActor).toHaveBeenCalledTimes(2)
    expect(signGet).toHaveBeenCalledWith({ ...target, ttlSeconds: 25, forceDownload: true })
    expect(responses.filter((r) => r.status === 302)).toHaveLength(2)
    expect(responses.filter((r) => r.status === 410)).toHaveLength(8)
    for (const response of responses) {
      expect(response.headers.get('Location')).toBe(response.status === 302 ? signedUrl : null)
      expect(response.headers.get('Cache-Control')).toContain('no-store')
      expect(response.headers.get('Referrer-Policy')).toBe('no-referrer')
    }
    expect((await store.getShare(share.token))?.downloadCount).toBe(2)
    const events = await store.listAudit(location, scoped.prefix, 100)
    expect(events.filter((e) => e.success && e.action === 'accessShare')).toHaveLength(2)
    const grantId = events.find((e) => e.action === 'createShare')?.detail?.shareId
    expect(grantId).toBeTruthy()
    expect(
      events.filter((e) => e.action === 'accessShare').every((e) => e.detail?.shareId === grantId),
    ).toBe(true)
    expect(JSON.stringify(events)).not.toContain(share.token)
    expect(JSON.stringify(events)).not.toContain('signature')
  })

  it('checks the creator’s current identity, grant permission, bucket and prefix before consuming', async () => {
    let creator: Actor | null = null
    const resolveShareCreator = vi.fn(async () => creator)
    const { grant, get, signGet, store } = setup({ resolveShareCreator })
    const share = await grant({ maxDownloads: 1 })
    for (creator of [
      null,
      { ...admin, id: 'other' },
      { ...admin, permissions: [] },
      { ...admin, allowedBuckets: [] },
      { ...admin, allowedPrefixes: ['other/'] },
    ]) {
      expect([403, 410]).toContain((await get(share.url)).status)
    }
    expect(resolveShareCreator).toHaveBeenCalledWith(admin.id)
    expect(signGet).not.toHaveBeenCalled()
    expect((await store.getShare(share.token))?.downloadCount).toBe(0)
    creator = editor
    expect((await get(share.url)).status).toBe(302)
  })

  it('checks persisted scopes on revocation and access, and supports host denial on redemption', async () => {
    let actor: Actor = admin
    const { post, get, grant, store, signGet } = setup({
      resolveActor: async () => actor,
      guard: ({ action }) => action !== 'accessShare',
    })
    const share = await grant()
    actor = { ...admin, allowedPrefixes: ['private/'] }
    expect((await post('revokeShare', { token: share.token })).status).toBe(403)
    actor = { ...admin, allowedBuckets: [{ ...location, profileId: 'other' }] }
    expect((await post('revokeShare', { token: share.token })).status).toBe(403)
    actor = { ...admin, permissions: [] }
    expect((await post('revokeShare', { token: share.token })).status).toBe(403)
    expect((await get(share.url)).status).toBe(403)
    expect(signGet).not.toHaveBeenCalled()
    const removed = setup({ store, profiles: [profiles[1]] })
    expect((await removed.get(share.url)).status).toBe(403)
    expect(removed.signGet).not.toHaveBeenCalled()
    expect((await store.getShare(share.token))?.revokedAt).toBeNull()
    actor = editor
    expect((await post('revokeShare', { token: share.token })).status).toBe(200)
    expect((await get(share.url)).status).toBe(410)
    expect(await store.listAudit(location, '', 100)).toContainEqual(
      expect.objectContaining({
        action: 'revokeShare',
        actorId: editor.id,
        success: true,
        key: target.key,
      }),
    )
  })

  it('bounds lifetimes and rechecks expiry and revocation after signing', async () => {
    vi.useFakeTimers()
    const { post, get, grant, signGet, store } = setup({ maxShareTtlSeconds: 3600 })
    expect((await post('createShare', { ...target, ttlSeconds: 3601 })).status).toBe(400)
    expect((await post('createShare', { ...target, ttlSeconds: 60, maxDownloads: 0 })).status).toBe(400)
    const expiring = await grant({ ttlSeconds: 1 })
    signGet.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(1000)
      return { url: signedUrl }
    })
    expect((await get(expiring.url)).status).toBe(410)
    expect(signGet).toHaveBeenCalledWith({ ...target, ttlSeconds: 1, forceDownload: true })
    expect((await get(expiring.url)).status).toBe(410)
    const revoking = await grant()
    signGet.mockImplementationOnce(async () => {
      await store.revokeShare(revoking.token, new Date().toISOString())
      return { url: signedUrl }
    })
    expect((await get(revoking.url)).status).toBe(410)
    expect((await store.getShare(revoking.token))?.downloadCount).toBe(0)
  })

  it('does not spend a download on signing failures or return an unaudited redirect', async () => {
    const { grant, get, store, signGet } = setup()
    const share = await grant({ maxDownloads: 1 })
    signGet.mockRejectedValueOnce(new Error('signer secret'))
    expect((await get(share.url)).status).toBe(500)
    expect((await store.getShare(share.token))?.downloadCount).toBe(0)
    vi.spyOn(store, 'audit').mockRejectedValueOnce(new Error('audit failed'))
    const response = await get(share.url)
    expect(response.status).toBe(500)
    expect(response.headers.get('Location')).toBeNull()
    expect((await response.json()).error.code).toBe('AUDIT_FAILED')
  })
})

it('requires mutation permission for replacement uploads, including multipart completion', async () => {
  const { post } = setup({ resolveActor: async () => ({ ...admin, permissions: ['object:upload'] }) })
  for (const action of ['signPut', 'startMultipart', 'finishMultipart'] as const) {
    expect((await post(action, { ...operations[action], overwrite: true })).status).toBe(403)
  }
})

it('limits per-object share inspection to the exact authorized key', async () => {
  const { grant, post } = setup({ resolveActor: async () => editor })
  const share = await grant()
  await grant({ key: target.key + '.bak' })
  expect(await (await post('shares', { ...location, prefix: target.key })).json()).toEqual([share])
  expect((await post('shares', { ...location, prefix: 'outside/key.txt' })).status).toBe(403)
})
