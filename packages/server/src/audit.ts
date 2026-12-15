import { createHash, randomUUID } from 'node:crypto'
import {
  GonjaError,
  type Actor,
  type AuditEvent,
  type Location,
  type StateStore,
} from '@gonja/core/contracts'
import { withinScope, type GuardContext } from './auth.js'

export function shareId(token: string) {
  // Correlate grant, access and revocation without recording a bearer credential.
  return createHash('sha256').update(token).digest('hex').slice(0, 24)
}

export function visibleEvent(actor: Actor, event: AuditEvent) {
  const destination = event.detail?.destination
  if (typeof destination !== 'string' || withinScope(actor, destination)) return event
  const detail = { ...event.detail }
  delete detail.destination
  return { ...event, detail }
}

/** Only explicitly selected fields belong here. Inputs may include sensitive metadata or policy text. */
export async function audited<T>(
  store: StateStore,
  actorId: string,
  action: GuardContext['action'],
  resource: Location & { key?: string; prefix?: string },
  perform: (detail: Record<string, unknown>) => Promise<T>,
): Promise<T> {
  const { profileId, bucket } = resource
  const key = resource.key ?? resource.prefix
  const detail: Record<string, unknown> = {}
  let success = false
  try {
    const result = await perform(detail)
    success = (detail.failures ?? 0) === 0
    return result
  } catch (error) {
    detail.code = error instanceof GonjaError ? error.code : 'INTERNAL_ERROR'
    throw error
  } finally {
    try {
      await store.audit({
        id: randomUUID(),
        actorId,
        action,
        at: new Date().toISOString(),
        profileId,
        bucket,
        key,
        success,
        detail: Object.keys(detail).length ? detail : undefined,
      })
    } catch (cause) {
      // A storage write or share consumption may already have committed.
      throw new GonjaError(
        'AUDIT_FAILED',
        'Audit recording failed. Verify the result before retrying.',
        500,
        { cause },
      )
    }
  }
}
