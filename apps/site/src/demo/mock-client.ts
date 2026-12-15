import {
  GonjaError,
  permissions,
  type Action,
  type AuditEvent,
  type Details,
  type Fields,
  type Input,
  type Listing,
  type Location,
  type Output,
  type Policy,
  type PolicyChange,
  type PolicyPreview,
  type Session,
  type Share,
  type Target,
} from '@gonja/core/contracts'
import {
  openPicker,
  type ClientOptions,
  type GonjaClient,
  type Locale,
  type PickerOptions,
  type ResolveOptions,
  type SelectedAsset,
  type UploadOptions,
} from '@gonja/ui'

export type { SelectedAsset }

interface StoredObject {
  key: string
  blob: Blob
  contentType?: string
  lastModified: string
  etag: string
  metadata: Fields
  tags: Fields
  cacheControl?: string
}

interface MockBucket {
  name: string
  publicBaseUrl?: string
  objects: Map<string, StoredObject>
  folders: Set<string>
  policy: Policy
}

export interface SeedFile {
  key: string
  type: string
  body: Blob | string
  metadata?: Fields
  tags?: Fields
  daysAgo?: number
}

export interface SeedBucket {
  name: string
  publicBaseUrl?: string
  policy?: Policy
  files: SeedFile[]
}

export interface MockClientOptions {
  profileId: string
  profileLabel: string
  buckets: SeedBucket[]
  locale?: Locale
  themeRoot?: HTMLElement
  /** Simulated network latency for each request, in milliseconds. */
  latency?: number
}

export interface MockGonjaClient extends GonjaClient {
  readonly locale: Locale
  /** Simulates GET /s/{token}: applies expiry, revocation and quota, then returns a short-lived URL. */
  redeemShare(token: string): Promise<string>
  dispose(): void
}

const MAX_PRESIGN = 3600
const MAX_SHARE = 365 * 86_400
const ACTOR = { id: 'demo-admin', label: 'Demo admin', permissions: [...permissions] }

const fail = (code: string, message: string, status = 400) => new GonjaError(code, message, status)
const notFound = () => fail('NOT_FOUND', 'The storage resource was not found.', 404)
const conflict = () => fail('CONFLICT', 'The destination already exists.', 409)

function validateKey(key: string, prefix = false) {
  if (prefix && key === '') return
  const parts = key.replace(/\/$/, '').split('/')
  const bad =
    typeof key !== 'string' ||
    !key ||
    new TextEncoder().encode(key).length > 1024 ||
    parts.some(
      (part) =>
        !part || part !== part.trim() || part === '.' || part === '..' || /[\\\p{Cc}]/u.test(part),
    )
  if (bad) throw fail('INVALID_KEY', 'Invalid or ambiguous object key.')
  if (prefix && !key.endsWith('/')) throw fail('INVALID_PREFIX', 'A prefix must end in /.')
}

function randomToken(bytes = 24) {
  const data = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function etagOf() {
  return (
    '"' +
    [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('') +
    '"'
  )
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function sortKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(sortKeys)
  if (obj && typeof obj === 'object')
    return Object.fromEntries(
      Object.keys(obj)
        .sort()
        .map((key) => [key, sortKeys((obj as Record<string, unknown>)[key])]),
    )
  return obj
}

/** Mirrors the line diff that @gonja/core returns for policy previews. */
function policyPreview(before: Policy, after: Policy): PolicyPreview {
  const previous = JSON.stringify(sortKeys(before), null, 2)
  const proposed = JSON.stringify(sortKeys(after), null, 2)
  let hash = 0
  for (const char of previous) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
  const revision = (hash >>> 0).toString(16).padStart(8, '0')
  let diff = 'No policy changes.'
  if (previous !== proposed) {
    const a = previous.split('\n')
    const b = proposed.split('\n')
    let start = 0
    let end = 0
    while (a[start] === b[start]) start++
    while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++
    diff = [
      '--- Current policy',
      '+++ Proposed policy',
      ...a.slice(0, start).map((line) => '  ' + line),
      ...a.slice(start, a.length - end).map((line) => '- ' + line),
      ...b.slice(start, b.length - end).map((line) => '+ ' + line),
      ...a.slice(a.length - end).map((line) => '  ' + line),
    ].join('\n')
  }
  return { before, after, diff, revision }
}

function proposedPolicy(bucket: string, change: PolicyChange): Policy {
  if (change.preset === 'private') return null
  if (change.preset === 'custom') {
    const statements = (change.policy as { Statement?: unknown } | null)?.Statement
    const list = Array.isArray(statements) ? statements : statements ? [statements] : []
    for (const item of list as Record<string, unknown>[]) {
      const actions = ([] as unknown[]).concat(item.Action ?? [])
      const anonymous = item.Principal === '*'
      if (
        anonymous &&
        item.Effect === 'Allow' &&
        actions.some(
          (action) =>
            !/^s3:(GetObject|GetObjectVersion|ListBucket|GetBucketLocation)$/i.test(String(action)),
        )
      )
        throw fail('UNSAFE_POLICY', 'Public grants must use explicit read-only S3 actions.')
    }
    return change.policy
  }
  const prefix = change.preset === 'prefix' ? change.prefix : ''
  if (change.preset === 'prefix') validateKey(prefix, true)
  return {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: '*',
        Action: ['s3:GetObject'],
        Resource: ['arn:aws:s3:::' + bucket + '/' + prefix + '*'],
      },
    ],
  }
}

export function createMockClient(config: MockClientOptions): MockGonjaClient {
  const { profileId, profileLabel } = config
  const latency = config.latency ?? 90
  const buckets = new Map<string, MockBucket>()
  const urls = new Map<string, string>()
  const shares = new Map<string, Share>()
  const events: AuditEvent[] = []
  const now = Date.now()

  for (const seed of config.buckets) {
    const bucket: MockBucket = {
      name: seed.name,
      publicBaseUrl: seed.publicBaseUrl,
      objects: new Map(),
      folders: new Set(),
      policy: seed.policy ?? null,
    }
    for (const file of seed.files) {
      const blob = typeof file.body === 'string' ? new Blob([file.body], { type: file.type }) : file.body
      bucket.objects.set(file.key, {
        key: file.key,
        blob,
        contentType: file.type,
        lastModified: new Date(
          now - (file.daysAgo ?? 0) * 86_400_000 - Math.random() * 3_600_000,
        ).toISOString(),
        etag: etagOf(),
        metadata: file.metadata ?? {},
        tags: file.tags ?? {},
      })
    }
    buckets.set(seed.name, bucket)
  }

  function bucketFor(location: Location) {
    const bucket = location.profileId === profileId ? buckets.get(location.bucket) : undefined
    if (!bucket) throw fail('FORBIDDEN', 'Access denied.', 403)
    return bucket
  }

  function objectFor(target: Target) {
    validateKey(target.key)
    const object = bucketFor(target).objects.get(target.key)
    if (!object) throw notFound()
    return object
  }

  function blobUrl(bucket: MockBucket, object: StoredObject) {
    const id = `${bucket.name}\u0000${object.key}\u0000${object.etag}`
    let url = urls.get(id)
    if (!url) {
      url = URL.createObjectURL(object.blob)
      urls.set(id, url)
    }
    return url
  }

  function forget(bucket: MockBucket, key: string) {
    const prefix = `${bucket.name}\u0000${key}\u0000`
    for (const [id, url] of urls) {
      if (id.startsWith(prefix)) {
        URL.revokeObjectURL(url)
        urls.delete(id)
      }
    }
  }

  function toAsset(bucket: MockBucket, object: StoredObject): SelectedAsset {
    return {
      profileId,
      bucket: bucket.name,
      key: object.key,
      size: object.blob.size,
      lastModified: object.lastModified,
      etag: object.etag,
      contentType: object.contentType,
      publicUrl: bucket.publicBaseUrl ? blobUrl(bucket, object) : undefined,
      mimeType: object.contentType ?? 'application/octet-stream',
    }
  }

  function toDetails(bucket: MockBucket, object: StoredObject): Details {
    return {
      ...toAsset(bucket, object),
      metadata: { ...object.metadata },
      tags: { ...object.tags },
      cacheControl: object.cacheControl,
    }
  }

  function exists(bucket: MockBucket, key: string) {
    return bucket.objects.has(key)
  }

  function list(input: Input<'list'>): Listing {
    const bucket = bucketFor(input)
    const { prefix, search = '', sort = 'name', order = 'asc', limit = 100, cursor } = input
    validateKey(prefix, true)
    const needle = search.toLowerCase()
    const folders = new Set<string>()
    const files: StoredObject[] = []
    const consider = (key: string) => {
      if (!key.startsWith(prefix) || key === prefix) return
      const rest = key.slice(prefix.length)
      const slash = rest.indexOf('/')
      if (slash >= 0) {
        const name = rest.slice(0, slash)
        if (name.toLowerCase().includes(needle)) folders.add(prefix + name + '/')
        return
      }
      const object = bucket.objects.get(key)
      if (object && rest.toLowerCase().includes(needle)) files.push(object)
    }
    for (const key of bucket.objects.keys()) consider(key)
    for (const key of bucket.folders) consider(key)
    const direction = order === 'asc' ? 1 : -1
    const rank = (object: StoredObject) =>
      sort === 'size' ? object.blob.size : sort === 'date' ? Date.parse(object.lastModified) : 0
    const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
    const folderList = [...folders].sort((a, b) => (sort === 'name' ? direction : 1) * byKey(a, b))
    files.sort((a, b) => direction * (rank(a) - rank(b) || byKey(a.key, b.key)))
    const entries: (string | StoredObject)[] =
      sort === 'name' && order === 'asc'
        ? [...folderList, ...files].sort((a, b) =>
            byKey(typeof a === 'string' ? a : a.key, typeof b === 'string' ? b : b.key),
          )
        : [...folderList, ...files]
    const offset = cursor ? Number.parseInt(cursor.slice(1), 36) : 0
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw fail('INVALID_CURSOR', 'Invalid cursor for this listing.')
    const page = entries.slice(offset, offset + limit)
    const result: Listing = {
      folders: page.filter((entry): entry is string => typeof entry === 'string'),
      files: page
        .filter((entry): entry is StoredObject => typeof entry !== 'string')
        .map((object) => toAsset(bucket, object)),
    }
    if (offset + limit < entries.length) result.cursor = 'o' + (offset + limit).toString(36)
    return result
  }

  function move(bucket: MockBucket, from: string, to: string, overwrite = false) {
    const object = bucket.objects.get(from)
    if (!object) throw notFound()
    if (from === to) return object
    if (exists(bucket, to) && !overwrite) throw conflict()
    if (exists(bucket, to)) forget(bucket, to)
    forget(bucket, from)
    bucket.objects.delete(from)
    const moved = { ...object, key: to, lastModified: new Date().toISOString() }
    bucket.objects.set(to, moved)
    return moved
  }

  function shareUrl(share: Share) {
    const page = new URL(location.href)
    page.hash = 's/' + share.token
    return { ...share, url: page.href }
  }

  function record(
    action: string,
    input: Partial<Target> & { prefix?: string },
    success: boolean,
    detail?: Record<string, unknown>,
  ) {
    if (action === 'session' || !input.bucket) return
    events.push({
      id: crypto.randomUUID(),
      actorId: ACTOR.id,
      action,
      at: new Date().toISOString(),
      profileId,
      bucket: input.bucket,
      key: input.key ?? input.prefix,
      success,
      detail,
    })
  }

  const handlers: { [K in Action]?: (input: Input<K>) => Output<K> | Promise<Output<K>> } = {
    session: (): Session => ({
      actor: ACTOR,
      maxPresignTtlSeconds: MAX_PRESIGN,
      profiles: [
        {
          id: profileId,
          label: profileLabel,
          buckets: [...buckets.values()].map(({ name, publicBaseUrl }) => ({ name, publicBaseUrl })),
        },
      ],
    }),
    list,
    stat: (input) => toDetails(bucketFor(input), objectFor(input)),
    confirmUpload: (input) => toAsset(bucketFor(input), objectFor(input)),
    preview: (input) => ({ url: blobUrl(bucketFor(input), objectFor(input)) }),
    publicUrl: (input) => {
      const bucket = bucketFor(input)
      if (!bucket.publicBaseUrl)
        throw fail('NO_PUBLIC_URL', 'This bucket has no configured public URL.', 409)
      return { url: blobUrl(bucket, objectFor(input)) }
    },
    signGet: (input) => {
      if (
        !Number.isSafeInteger(input.ttlSeconds) ||
        input.ttlSeconds < 1 ||
        input.ttlSeconds > MAX_PRESIGN
      )
        throw fail('INVALID_INPUT', 'Requested lifetime exceeds the server limit.')
      return { url: blobUrl(bucketFor(input), objectFor(input)) }
    },
    folder: (input) => {
      validateKey(input.key, true)
      const bucket = bucketFor(input)
      if (bucket.folders.has(input.key)) throw conflict()
      bucket.folders.add(input.key)
    },
    remove: (input) => {
      const bucket = bucketFor(input)
      validateKey(input.key)
      if (input.key.endsWith('/')) {
        bucket.folders.delete(input.key)
        return
      }
      if (!bucket.objects.has(input.key)) return
      forget(bucket, input.key)
      bucket.objects.delete(input.key)
    },
    edit: (input) => {
      const bucket = bucketFor(input)
      const object = objectFor(input)
      if (input.metadata) object.metadata = { ...input.metadata }
      if (input.tags) {
        if (Object.keys(input.tags).length > 10)
          throw fail('INVALID_INPUT', 'S3 allows at most 10 object tags.')
        object.tags = { ...input.tags }
      }
      if (input.contentType !== undefined) {
        object.contentType = input.contentType
        object.blob = object.blob.slice(0, object.blob.size, input.contentType)
      }
      if (input.cacheControl !== undefined) object.cacheControl = input.cacheControl || undefined
      forget(bucket, object.key)
      object.lastModified = new Date().toISOString()
      return toDetails(bucket, object)
    },
    move: (input) => {
      validateKey(input.key)
      validateKey(input.destination)
      const bucket = bucketFor(input)
      return toAsset(bucket, move(bucket, input.key, input.destination, input.overwrite))
    },
    moveFolder: (input) => {
      validateKey(input.key, true)
      validateKey(input.destination, true)
      if (input.destination.startsWith(input.key))
        throw fail('INVALID_INPUT', 'A folder cannot move into itself.')
      const bucket = bucketFor(input)
      const limit = input.limit ?? 100
      const keys = [...bucket.objects.keys()]
        .filter((key) => key.startsWith(input.key) && (!input.after || key > input.after))
        .sort()
      const pageKeys = keys.slice(0, limit)
      const result: Output<'moveFolder'> = { moved: [], failures: [] }
      for (const key of pageKeys) {
        const destination = input.destination + key.slice(input.key.length)
        try {
          move(bucket, key, destination)
          result.moved.push(destination)
        } catch (error) {
          result.failures.push({ key, message: (error as Error).message })
        }
      }
      if (keys.length > limit) result.nextAfter = pageKeys.at(-1)
      else {
        for (const folder of [...bucket.folders]) {
          if (!folder.startsWith(input.key)) continue
          bucket.folders.delete(folder)
          if (!result.failures.length)
            bucket.folders.add(input.destination + folder.slice(input.key.length))
        }
        if (!result.failures.length) bucket.folders.add(input.destination)
      }
      return result
    },
    createShare: (input) => {
      const bucket = bucketFor(input)
      objectFor(input)
      if (input.key.endsWith('/')) throw fail('INVALID_INPUT', 'Expected a file key.')
      if (input.ttlSeconds > MAX_SHARE)
        throw fail('INVALID_INPUT', 'Requested lifetime exceeds the server limit.')
      const created = new Date()
      const share: Share = {
        profileId,
        bucket: bucket.name,
        key: input.key,
        token: randomToken(),
        createdAt: created.toISOString(),
        createdBy: ACTOR.id,
        expiresAt: new Date(created.getTime() + input.ttlSeconds * 1000).toISOString(),
        maxDownloads: input.maxDownloads ?? null,
        downloadCount: 0,
        revokedAt: null,
        forceDownload: input.forceDownload ?? false,
      }
      shares.set(share.token, share)
      return shareUrl(share)
    },
    revokeShare: ({ token }) => {
      const share = shares.get(token)
      if (!share) throw notFound()
      if (share.revokedAt) throw fail('SHARE_UNAVAILABLE', 'This share is no longer available.', 410)
      share.revokedAt = new Date().toISOString()
    },
    shares: (input) => {
      bucketFor(input)
      const exact = input.prefix !== '' && !input.prefix.endsWith('/')
      return [...shares.values()]
        .filter(
          (share) =>
            share.bucket === input.bucket &&
            (exact ? share.key === input.prefix : share.key.startsWith(input.prefix)) &&
            (!input.before ||
              share.createdAt < input.before.at ||
              (share.createdAt === input.before.at && share.token < input.before.id)),
        )
        .sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.token < b.token ? 1 : -1,
        )
        .slice(0, input.limit ?? 100)
        .map(shareUrl)
    },
    audit: (input) => {
      bucketFor(input)
      return events
        .filter(
          (event) =>
            event.bucket === input.bucket &&
            (event.key ?? '').startsWith(input.prefix) &&
            (!input.before ||
              event.at < input.before.at ||
              (event.at === input.before.at && event.id < input.before.id)),
        )
        .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1))
        .slice(0, input.limit ?? 100)
        .map((event) => structuredClone(event))
    },
    policy: (input) => ({ policy: structuredClone(bucketFor(input).policy) }),
    previewPolicy: (input) => {
      const bucket = bucketFor(input)
      return policyPreview(bucket.policy, proposedPolicy(bucket.name, input.change))
    },
    applyPolicy: (input) => {
      const bucket = bucketFor(input)
      const result = policyPreview(bucket.policy, proposedPolicy(bucket.name, input.change))
      if (result.revision !== input.revision)
        throw fail('STALE_POLICY', 'The policy changed. Preview it again.', 409)
      bucket.policy = structuredClone(result.after)
      return result
    },
    pending: (input) => {
      bucketFor(input)
      return []
    },
    abortMultipart: () => undefined,
  }

  const options: ClientOptions = {
    baseUrl: 'memory://gonja',
    locale: config.locale ?? 'en',
    location: { profileId, bucket: config.buckets[0]!.name },
    themeRoot: config.themeRoot,
  }

  async function request<K extends Action>(
    action: K,
    input: Input<K>,
    signal?: AbortSignal,
  ): Promise<Output<K>> {
    await sleep(latency * (0.6 + Math.random() * 0.8), signal)
    const handler = handlers[action] as ((input: Input<K>) => Output<K> | Promise<Output<K>>) | undefined
    if (!handler) throw fail('UNSUPPORTED', `The in-browser demo does not implement ${action}.`, 501)
    const resource = input as Partial<Target> & { prefix?: string }
    try {
      const result = await handler(structuredClone(input))
      record(
        action,
        resource,
        true,
        action === 'move' || action === 'moveFolder'
          ? { destination: (input as { destination: string }).destination }
          : undefined,
      )
      return result
    } catch (error) {
      record(action, resource, false, {
        code: error instanceof GonjaError ? error.code : 'INTERNAL_ERROR',
      })
      throw error
    }
  }

  const listeners = new Set<(locale: Locale) => void>()

  const client: MockGonjaClient = {
    options,
    get locale() {
      return options.locale ?? 'en'
    },
    setLocale(next: Locale) {
      if ((options.locale ?? 'en') === next) return
      options.locale = next
      for (const listener of [...listeners]) listener(next)
    },
    onLocaleChange(listener: (locale: Locale) => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    request,
    async upload(file: File, onProgress?: (percent: number) => void, settings: UploadOptions = {}) {
      const { signal, overwrite } = settings
      signal?.throwIfAborted()
      const bucket = bucketFor({
        profileId: settings.profileId ?? profileId,
        bucket: settings.bucket ?? options.location!.bucket,
      })
      const key = settings.key ?? (options.prefix ?? '') + file.name
      validateKey(key)
      if (key.endsWith('/')) throw fail('INVALID_INPUT', 'A file key cannot end in /.')
      if (exists(bucket, key) && !overwrite)
        throw fail('CONFLICT', 'An object already exists at this key.', 409)
      onProgress?.(0)
      const duration = Math.min(2400, Math.max(500, file.size / 6000))
      const steps = 14
      for (let step = 1; step < steps; step++) {
        await sleep(duration / steps, signal)
        onProgress?.(Math.floor((step * 99) / steps))
      }
      forget(bucket, key)
      const object: StoredObject = {
        key,
        blob: file,
        contentType: file.type || 'application/octet-stream',
        lastModified: new Date().toISOString(),
        etag: etagOf(),
        metadata: {},
        tags: {},
      }
      bucket.objects.set(key, object)
      record('confirmUpload', { bucket: bucket.name, key }, true, {
        size: file.size,
        overwrite: !!overwrite,
      })
      onProgress?.(100)
      return toAsset(bucket, object)
    },
    openPicker(settings?: PickerOptions) {
      return openPicker(client, { themeRoot: options.themeRoot, ...settings })
    },
    async resolveUrl(
      target: Target,
      { mode = 'preview', ttlSeconds = 300, forceDownload = false }: ResolveOptions = {},
    ) {
      const { profileId: id, bucket, key } = target
      const plain = { profileId: id, bucket, key }
      if (mode === 'public') return (await request('publicUrl', plain)).url
      if (mode === 'signed')
        return (await request('signGet', { ...plain, ttlSeconds, forceDownload })).url
      return (await request('preview', plain)).url
    },
    async redeemShare(token: string) {
      await sleep(latency)
      const share = shares.get(token)
      if (!share) throw notFound()
      const target = { profileId, bucket: share.bucket, key: share.key }
      const unavailable =
        share.revokedAt !== null ||
        !(Date.parse(share.expiresAt) > Date.now()) ||
        (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads)
      record('accessShare', target, !unavailable)
      if (unavailable) throw fail('SHARE_UNAVAILABLE', 'This share is no longer available.', 410)
      share.downloadCount++
      return blobUrl(bucketFor(target), objectFor(target))
    },
    dispose() {
      listeners.clear()
      for (const url of urls.values()) URL.revokeObjectURL(url)
      urls.clear()
    },
  }
  return client
}
