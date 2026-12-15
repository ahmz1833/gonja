import { createHash, randomBytes } from 'node:crypto'
import { createStorage } from '@gonja/core'
import {
  GonjaError,
  type Actor,
  type Input,
  type Output,
  type Profile,
  type Share,
  type StateStore,
  type StorageApi,
  type StorageService,
  type Target,
} from '@gonja/core/contracts'
import { audited, shareId, visibleEvent } from './audit.js'
import {
  checkOperation,
  checkResource,
  forbidden,
  knownBucket,
  parseActor,
  requirePermission,
  sameLocation,
  session,
  type AuthContextResolver,
  type GuardContext,
  type PermissionGuard,
} from './auth.js'
import { isAction, parseOperation, tokenPattern, type Operation } from './validation.js'

export interface ServerConfig {
  profiles: Profile[]
  store: StateStore
  resolveActor: AuthContextResolver
  /** Optional additional authorization, including anonymous share access. */
  guard?: PermissionGuard
  /** Recheck the creator's current identity, link:share permission and scopes at redemption. */
  resolveShareCreator?: (actorId: string) => Promise<Actor | null>
  /** Defaults to /api/gonja. */
  basePath?: string
  /** Absolute HTTP(S) URL or root-relative path. Defaults to `${basePath}/s`. */
  shareBaseUrl?: string
  /** Maximum user-selected GET lifetime. Defaults to one hour, at most seven days. */
  maxPresignTtlSeconds?: number
  /** Maximum share lifetime. Defaults to one year. */
  maxShareTtlSeconds?: number
  /** Maximum JSON request size, including chunked requests. Defaults to 1 MiB. */
  maxBodyBytes?: number
  storage?: StorageService
  /** For host-side diagnostics only. Errors can include sensitive provider information. */
  onError?: (error: unknown) => void | Promise<void>
}

export type GonjaHandler = ((request: Request, context?: unknown) => Promise<Response>) & {
  redeemShare(request: Request, token: string): Promise<Response>
}

type Params = { token?: string | string[] }

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}

function httpUrl(value: string) {
  const url = new URL(value)
  if (!/^https?:\/\//i.test(value) || url.username || url.password || /[\\\s]/.test(value)) {
    throw new TypeError('Expected an absolute HTTP(S) URL without credentials.')
  }
  return url
}

function shareUrl(value: string) {
  if (typeof value !== 'string' || /[?#\\\s]/.test(value) || value.startsWith('//'))
    throw new TypeError('Invalid share base URL.')
  const base = value.startsWith('/') ? value : httpUrl(value).href
  return base.replace(/\/+$/, '')
}

function methodNotAllowed(method: string) {
  return Response.json(
    { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } },
    { status: 405, headers: { ...headers, Allow: method } },
  )
}

function positiveLimit(number: number, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(number) || number < 1 || number > max)
    throw new RangeError('Invalid server limit.')
  return number
}

function checkTtl(ttl: number, limit: number) {
  if (ttl > limit) throw new GonjaError('INVALID_INPUT', 'Requested lifetime exceeds the server limit.')
}

function asTarget({ profileId, bucket, key }: Target): Target {
  return { profileId, bucket, key }
}

function notFound() {
  return new GonjaError('NOT_FOUND', 'Resource not found.', 404)
}

function unavailable() {
  return new GonjaError('SHARE_UNAVAILABLE', 'This share is no longer available.', 410)
}

async function allow(guard: PermissionGuard | undefined, context: GuardContext) {
  if (!guard) return
  // The guard must not be able to rewrite a target after its scope has been checked.
  const { request, ...data } = context
  if ((await guard({ request, ...structuredClone(data) })) !== true) throw forbidden()
}

function storageCall<K extends keyof StorageApi>(
  storage: StorageService,
  operation: { action: K; input: Input<K> },
): Promise<Output<K>> {
  return storage[operation.action](operation.input)
}

export function createHandler(config: ServerConfig): GonjaHandler {
  const { store, guard, resolveActor, resolveShareCreator, onError } = config
  const profiles = structuredClone(config.profiles)
  const storage = config.storage ?? createStorage(profiles)
  const maxBody = positiveLimit(config.maxBodyBytes ?? 1024 * 1024)
  const maxPresign = positiveLimit(config.maxPresignTtlSeconds ?? 3600, 604_800)
  const maxShare = positiveLimit(config.maxShareTtlSeconds ?? 365 * 86_400, 2_147_483_647)
  const shortTtl = Math.min(60, maxPresign)
  const base = config.basePath ?? '/api/gonja'
  if (
    !/^\/(?:[\w.~-]+\/)*[\w.~-]*$/.test(base) ||
    new URL(base, 'https://localhost').pathname !== base
  ) {
    throw new TypeError('Invalid handler base path.')
  }
  const path = base.replace(/\/$/, '')
  const shareBase = config.shareBaseUrl === undefined ? path + '/s' : shareUrl(config.shareBaseUrl)
  // Hosts can back StateStore with rows that have additional private columns.
  const withUrl = (share: Share): Output<'createShare'> => ({
    ...asTarget(share),
    token: share.token,
    createdAt: share.createdAt,
    createdBy: share.createdBy,
    expiresAt: share.expiresAt,
    maxDownloads: share.maxDownloads,
    downloadCount: share.downloadCount,
    revokedAt: share.revokedAt,
    forceDownload: share.forceDownload,
    url: shareBase + '/' + share.token,
  })

  async function redeem(request: Request, token: string) {
    if (!tokenPattern.test(token)) throw notFound()
    const share = await store.getShare(token)
    if (!share || share.token !== token) throw notFound()
    return audited(store, 'anonymous', 'accessShare', share, async (detail) => {
      detail.shareId = shareId(token)
      if (
        share.revokedAt !== null ||
        !(Date.parse(share.expiresAt) > Date.now()) ||
        (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads)
      )
        throw unavailable()
      const target = asTarget(share)
      let actor: Actor | null = null
      if (resolveShareCreator) {
        const current = await resolveShareCreator(share.createdBy)
        if (!current || current.id !== share.createdBy) throw unavailable()
        actor = parseActor(current)
        requirePermission(actor, 'createShare')
      }
      checkResource(profiles, actor, target)
      await allow(guard, { request, action: 'accessShare', input: target, actor, share })
      // Sign first so a provider error doesn't use a download. Never release
      // the URL until the store rechecks expiry, revocation and quota atomically.
      const remaining = Math.ceil((Date.parse(share.expiresAt) - Date.now()) / 1000)
      if (remaining <= 0) throw unavailable()
      const { url } = await storage.signGet({
        ...target,
        ttlSeconds: Math.min(shortTtl, remaining),
        forceDownload: share.forceDownload,
      })
      const location = httpUrl(url).href
      const consumed = await store.consumeShare(token, new Date().toISOString())
      if (
        !consumed ||
        !sameLocation(consumed, target) ||
        consumed.key !== target.key ||
        consumed.token !== token ||
        consumed.createdBy !== share.createdBy ||
        consumed.forceDownload !== share.forceDownload
      )
        throw unavailable()
      detail.downloadCount = consumed.downloadCount
      return new Response(null, { status: 302, headers: { ...headers, Location: location } })
    })
  }

  async function run(request: Request, actor: Actor, operation: Operation) {
    if (operation.action === 'session') {
      await allow(guard, { request, actor, ...operation })
      return session(profiles, actor, maxPresign)
    }
    if (operation.action === 'revokeShare') {
      const { token } = operation.input
      const share = await store.getShare(token)
      if (!share || share.token !== token) {
        requirePermission(actor, operation.action)
        throw notFound()
      }
      return audited(store, actor.id, operation.action, share, async (detail) => {
        detail.shareId = shareId(token)
        requirePermission(actor, operation.action)
        checkResource(profiles, actor, share)
        await allow(guard, { request, actor, ...operation, share })
        if (!(await store.revokeShare(token, new Date().toISOString()))) throw unavailable()
      })
    }

    if (!knownBucket(profiles, operation.input)) throw forbidden()
    return audited(store, actor.id, operation.action, operation.input, async (detail) => {
      requirePermission(actor, operation.action)
      checkOperation(profiles, actor, operation)
      await allow(guard, { request, actor, ...operation })
      switch (operation.action) {
        case 'preview':
          return storage.signGet({ ...operation.input, ttlSeconds: shortTtl })
        case 'confirmUpload': {
          const { size, lastModified, etag, contentType, publicUrl } = await storage.stat(
            operation.input,
          )
          return { ...operation.input, size, lastModified, etag, contentType, publicUrl }
        }
        case 'createShare': {
          const { ttlSeconds, maxDownloads, forceDownload } = operation.input
          checkTtl(ttlSeconds, maxShare)
          const target = asTarget(operation.input)
          await storage.stat(target)
          const created = new Date()
          const share: Share = {
            ...target,
            token: randomBytes(24).toString('base64url'),
            createdAt: created.toISOString(),
            createdBy: actor.id,
            expiresAt: new Date(created.getTime() + ttlSeconds * 1000).toISOString(),
            maxDownloads: maxDownloads ?? null,
            downloadCount: 0,
            revokedAt: null,
            forceDownload: forceDownload ?? false,
          }
          Object.assign(detail, {
            shareId: shareId(share.token),
            expiresAt: share.expiresAt,
            maxDownloads: share.maxDownloads,
            forceDownload: share.forceDownload,
          })
          await store.createShare(share)
          return withUrl(share)
        }
        case 'shares': {
          const { prefix, limit = 100, before } = operation.input
          const exact = prefix !== '' && !prefix.endsWith('/')
          const shares = await store.listShares(operation.input, prefix, limit, before)
          return shares
            .filter(
              (share) =>
                sameLocation(share, operation.input) &&
                (exact ? share.key === prefix : share.key.startsWith(prefix)),
            )
            .slice(0, limit)
            .map(withUrl)
        }
        case 'audit': {
          const { prefix, limit = 100, before } = operation.input
          const events = await store.listAudit(operation.input, prefix, limit, before)
          return events
            .filter(
              (event) => sameLocation(event, operation.input) && (event.key ?? '').startsWith(prefix),
            )
            .slice(0, limit)
            .map((event) => visibleEvent(actor, event))
        }
        case 'signGet':
          checkTtl(operation.input.ttlSeconds, maxPresign)
          detail.ttlSeconds = operation.input.ttlSeconds
          detail.forceDownload = !!operation.input.forceDownload
          break
        case 'signPut':
        case 'startMultipart':
          detail.size = operation.input.size
          detail.overwrite = !!operation.input.overwrite
          break
        case 'edit':
          detail.fields = Object.keys(operation.input).filter(
            (field) => !['bucket', 'profileId', 'key'].includes(field),
          )
          break
        case 'move':
          detail.destination = operation.input.destination
          break
        case 'moveFolder': {
          detail.destination = operation.input.destination
          const result = await storage.moveFolder(operation.input)
          detail.moved = result.moved.length
          detail.failures = result.failures.length
          detail.movedKeys = result.moved.map(
            (key) => operation.input.key + key.slice(operation.input.destination.length),
          )
          detail.failedKeys = result.failures.map((item) => item.key)
          return result
        }
        case 'previewPolicy':
        case 'applyPolicy':
          detail.preset = operation.input.change.preset
          if (operation.input.change.preset === 'prefix') detail.prefix = operation.input.change.prefix
          if (operation.action === 'applyPolicy') {
            detail.revision = operation.input.revision
            const result = await storage.applyPolicy(operation.input)
            detail.appliedHash = createHash('sha256').update(JSON.stringify(result.after)).digest('hex')
            return result
          }
          break
      }
      return storageCall(storage, operation)
    })
  }

  async function redeemShare(request: Request, token: string) {
    if (request.method !== 'GET') return methodNotAllowed('GET')
    return redeem(request, token).catch(failure)
  }

  async function handle(request: Request) {
    try {
      const pathname = new URL(request.url).pathname
      if (!pathname.startsWith(path + '/')) throw notFound()
      const route = pathname.slice(path.length + 1)
      const action = isAction(route) ? route : null
      if (!action) {
        if (!route.startsWith('s/')) throw notFound()
        return redeemShare(request, route.slice(2))
      }
      if (request.method !== 'POST') return methodNotAllowed('POST')
      const principal = await resolveActor(request)
      if (!principal) throw new GonjaError('UNAUTHENTICATED', 'Authentication required.', 401)
      const actor = parseActor(principal)
      const operation = await parseOperation(action, request, maxBody)
      const result = await run(request, actor, operation)
      return Response.json(result ?? null, { headers })
    } catch (error) {
      return failure(error)
    }
  }

  async function failure(error: unknown) {
    const safe =
      error instanceof GonjaError && error.status >= 400 && error.status <= 599
        ? error
        : new GonjaError('INTERNAL_ERROR', 'The request could not be completed.', 500)
    if (onError && safe.status >= 500) {
      try {
        await onError(error)
      } catch {
        /* Diagnostics cannot change the public response. */
      }
    }
    return Response.json(
      { error: { code: safe.code, message: safe.message } },
      { status: safe.status, headers },
    )
  }

  return Object.assign(handle, { redeemShare })
}

export function createShareHandler(source: GonjaHandler | ServerConfig) {
  const handler = typeof source === 'function' ? source : createHandler(source)
  return async (
    request: Request,
    context?: { params?: Params | Promise<Params> },
  ): Promise<Response> => {
    if (request.method !== 'GET') return methodNotAllowed('GET')
    const token = (await context?.params)?.token
    const param = Array.isArray(token) ? token[0] : token
    return handler.redeemShare(
      request,
      param ?? new URL(request.url).pathname.split('/').filter(Boolean).at(-1) ?? '',
    )
  }
}
