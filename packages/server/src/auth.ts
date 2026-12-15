import { validateKey, validatePrefix } from '@gonja/core'
import {
  GonjaError,
  permissions,
  type Action,
  type Actor,
  type Location,
  type Permission,
  type Profile,
  type Session,
  type Share,
  type Target,
} from '@gonja/core/contracts'
import { z } from 'zod'
import type { Operation } from './validation.js'

export type AuthContextResolver = (request: Request) => Promise<Actor | null>
export type GuardContext = { request: Request } & (
  | (Operation & { actor: Actor; share?: Share })
  | { action: 'accessShare'; input: Target; actor: Actor | null; share: Share }
)
/** Runs after built-in permissions and scopes. Only an explicit true permits the operation. */
export type PermissionGuard = (context: GuardContext) => boolean | Promise<boolean>

const identifier = z.string().regex(/\S/u)
const actorSchema = z.object({
  id: identifier,
  label: z.string().optional(),
  permissions: z.array(z.enum(permissions)),
  allowedBuckets: z.array(z.object({ profileId: identifier, bucket: identifier })).optional(),
  allowedPrefixes: z.array(z.string()).optional(),
})

const bucketWide = new Set<Permission>(['policy:read', 'policy:write', 'upload:cleanup'])

export function forbidden() {
  return new GonjaError('FORBIDDEN', 'Access denied.', 403)
}

/** Project the host principal onto the public actor contract. Never echo a session or its secrets. */
export function parseActor(value: Actor): Actor {
  const parsed = actorSchema.safeParse(value)
  if (!parsed.success) throw forbidden()
  const actor = parsed.data
  if (actor.allowedPrefixes) {
    for (const prefix of actor.allowedPrefixes) validatePrefix(prefix)
    actor.permissions = actor.permissions.filter((permission) => !bucketWide.has(permission))
  }
  return actor
}

const required = {
  list: 'bucket:list',
  stat: 'object:read',
  publicUrl: 'object:read',
  preview: 'object:read',
  folder: 'object:mutate',
  edit: 'object:mutate',
  move: 'object:mutate',
  moveFolder: 'object:mutate',
  remove: 'object:delete',
  signPut: 'object:upload',
  startMultipart: 'object:upload',
  signPart: 'object:upload',
  finishMultipart: 'object:upload',
  confirmUpload: 'object:upload',
  pending: 'upload:cleanup',
  signGet: 'link:presign',
  createShare: 'link:share',
  revokeShare: 'link:share',
  shares: 'link:share',
  policy: 'policy:read',
  previewPolicy: 'policy:write',
  applyPolicy: 'policy:write',
  audit: 'audit:read',
} satisfies Record<Exclude<Action, 'session' | 'abortMultipart'>, Permission>

export function requirePermission(actor: Actor, action: Action) {
  if (action === 'session') return
  if (action === 'abortMultipart') {
    if (actor.permissions.includes('object:upload') || actor.permissions.includes('upload:cleanup'))
      return
  } else if (actor.permissions.includes(required[action])) return
  throw forbidden()
}

export function sameLocation(a: Location, b: Location) {
  return a.profileId === b.profileId && a.bucket === b.bucket
}

function allowedBucket(actor: Actor, location: Location) {
  return !actor.allowedBuckets || actor.allowedBuckets.some((allowed) => sameLocation(allowed, location))
}

export function withinScope(actor: Actor, path: string) {
  return !actor.allowedPrefixes || actor.allowedPrefixes.some((prefix) => path.startsWith(prefix))
}

export function knownBucket(profiles: Profile[], location: Location) {
  return profiles.some(
    (profile) =>
      profile.id === location.profileId &&
      profile.buckets.some((bucket) => bucket.name === location.bucket),
  )
}

export function session(profiles: Profile[], actor: Actor, maxPresignTtlSeconds: number): Session {
  return {
    actor,
    maxPresignTtlSeconds,
    profiles: profiles
      .map(({ id, label, buckets }) => ({
        id,
        label,
        buckets: buckets
          .filter(
            ({ name }) =>
              allowedBucket(actor, { profileId: id, bucket: name }) &&
              actor.allowedPrefixes?.length !== 0,
          )
          .map(({ name, publicBaseUrl }) => ({ name, publicBaseUrl })),
      }))
      .filter((profile) => profile.buckets.length > 0),
  }
}

function checkPath(actor: Actor | null, path: string, prefix: boolean) {
  if (prefix) validatePrefix(path)
  else validateKey(path)
  if (actor && !withinScope(actor, path)) throw forbidden()
}

export function checkResource(
  profiles: Profile[],
  actor: Actor | null,
  input: Location & { key?: string; prefix?: string },
) {
  if (!knownBucket(profiles, input) || (actor && !allowedBucket(actor, input))) throw forbidden()
  if (input.key !== undefined) checkPath(actor, input.key, false)
  if (input.prefix !== undefined) checkPath(actor, input.prefix, true)
}

export function checkOperation(profiles: Profile[], actor: Actor, operation: Operation) {
  if (operation.action === 'session' || operation.action === 'revokeShare') return
  if (operation.action === 'shares' && operation.input.prefix && !operation.input.prefix.endsWith('/')) {
    const { profileId, bucket, prefix } = operation.input
    checkResource(profiles, actor, { profileId, bucket, key: prefix })
    return
  }
  checkResource(profiles, actor, operation.input)
  if (
    'overwrite' in operation.input &&
    operation.input.overwrite &&
    !actor.permissions.includes('object:mutate')
  ) {
    throw forbidden()
  }
  switch (operation.action) {
    case 'folder':
      validatePrefix(operation.input.key)
      break
    case 'createShare':
      if (operation.input.key.endsWith('/'))
        throw new GonjaError('INVALID_INPUT', 'Expected a file key.')
      break
    case 'move':
      checkPath(actor, operation.input.destination, false)
      break
    case 'moveFolder': {
      const { key, destination, after } = operation.input
      validatePrefix(key)
      checkPath(actor, destination, true)
      if (after !== undefined) {
        checkPath(actor, after, false)
        if (!after.startsWith(key)) throw new GonjaError('INVALID_INPUT', 'Invalid folder continuation.')
      }
      break
    }
    case 'previewPolicy':
    case 'applyPolicy':
      if (operation.input.change.preset === 'prefix')
        checkPath(actor, operation.input.change.prefix, true)
  }
}
