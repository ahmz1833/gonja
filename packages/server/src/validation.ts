import { GonjaError, type Action, type Input } from '@gonja/core/contracts'
import { z } from 'zod'

const text = z.string().regex(/^[^\u0000-\u001f\u007f]*$/u)
const identifier = text.min(1)
const positive = z.int().positive()
const size = z.int().nonnegative()
const limit = positive.max(1000).optional()
const fields = z.record(identifier, text)
const location = { profileId: identifier, bucket: identifier }
const target = { ...location, key: identifier.max(1024) }
const scoped = { ...location, prefix: text.max(1024) }
const history = z.strictObject({
  ...scoped,
  limit,
  before: z.strictObject({ at: z.iso.datetime({ precision: 3 }), id: identifier.max(256) }).optional(),
})
const overwrite = z.boolean().optional()
const contentType = identifier
const upload = z.strictObject({ ...target, contentType, size, overwrite })
const multipart = { ...target, uploadId: identifier }
const partNumber = positive.max(10_000)
const forceDownload = z.boolean().optional()
const change = z.discriminatedUnion('preset', [
  z.strictObject({ preset: z.literal('private') }),
  z.strictObject({ preset: z.literal('public') }),
  z.strictObject({ preset: z.literal('prefix'), prefix: identifier }),
  z.strictObject({ preset: z.literal('custom'), policy: z.record(z.string(), z.unknown()).nullable() }),
])
export const tokenPattern = /^[A-Za-z0-9_-]{32}$/

const schemas = {
  session: z.strictObject({}),
  list: z.strictObject({
    ...scoped,
    search: text.optional(),
    sort: z.enum(['name', 'size', 'date']).optional(),
    order: z.enum(['asc', 'desc']).optional(),
    cursor: identifier.optional(),
    limit,
  }),
  stat: z.strictObject(target),
  folder: z.strictObject(target),
  remove: z.strictObject(target),
  edit: z
    .strictObject({
      ...target,
      metadata: fields.optional(),
      tags: fields.optional(),
      contentType: contentType.optional(),
      cacheControl: text.optional(),
    })
    .refine(
      (input) =>
        input.metadata !== undefined ||
        input.tags !== undefined ||
        input.contentType !== undefined ||
        input.cacheControl !== undefined,
    ),
  move: z.strictObject({ ...target, destination: identifier, overwrite }),
  moveFolder: z.strictObject({
    ...target,
    destination: identifier,
    after: identifier.optional(),
    limit,
  }),
  signPut: upload,
  startMultipart: upload,
  signPart: z.strictObject({ ...multipart, partNumber, size: positive.max(5 * 1024 ** 3) }),
  finishMultipart: z.strictObject({
    ...multipart,
    parts: z
      .array(z.strictObject({ partNumber, etag: identifier }))
      .min(1)
      .max(10_000),
    overwrite,
  }),
  abortMultipart: z.strictObject(multipart),
  pending: z.strictObject({ ...scoped, olderThanSeconds: size.optional() }),
  confirmUpload: z.strictObject(target),
  publicUrl: z.strictObject(target),
  preview: z.strictObject(target),
  signGet: z.strictObject({
    ...target,
    ttlSeconds: positive,
    forceDownload,
    filename: identifier.optional(),
  }),
  policy: z.strictObject(location),
  previewPolicy: z.strictObject({ ...location, change }),
  applyPolicy: z.strictObject({ ...location, change, revision: identifier }),
  createShare: z.strictObject({
    ...target,
    ttlSeconds: positive,
    maxDownloads: positive.max(2_147_483_647).optional(),
    forceDownload,
  }),
  revokeShare: z.strictObject({ token: z.string().regex(tokenPattern) }),
  shares: history,
  audit: history,
} satisfies { [K in Action]: z.ZodType<Input<K>> }

export type Operation = { [K in Action]: { action: K; input: Input<K> } }[Action]

export function isAction(name: string): name is Action {
  return Object.hasOwn(schemas, name)
}

function invalidBody() {
  return new GonjaError('INVALID_INPUT', 'Invalid JSON request body.')
}

// Reject keys that can alter prototypes downstream, invalid Unicode that encodes
// as a different S3 key, and excessive nesting before passing data to Zod.
function checkJson(value: unknown, depth = 0): void {
  if (depth > 32) throw invalidBody()
  if (typeof value === 'string' && /[\ud800-\udfff]/u.test(value)) throw invalidBody()
  if (typeof value === 'number' && !Number.isFinite(value)) throw invalidBody()
  // A multipart manifest is the largest collection in this API. Reject larger
  // arrays before per-element parsing can allocate an unbounded list of issues.
  if (Array.isArray(value)) {
    if (value.length > 10_000) throw invalidBody()
    for (const child of value) checkJson(child, depth + 1)
    return
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length > 10_000) throw invalidBody()
    for (const key of keys) {
      if (
        key === '__proto__' ||
        key === 'prototype' ||
        key === 'constructor' ||
        /[\ud800-\udfff]/u.test(key)
      )
        throw invalidBody()
      checkJson((value as Record<string, unknown>)[key], depth + 1)
    }
  }
}

async function readJson(request: Request, maxBytes: number) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new GonjaError('UNSUPPORTED_MEDIA_TYPE', 'Expected application/json.', 415)
  }
  const tooLarge = () => new GonjaError('BODY_TOO_LARGE', 'Request body is too large.', 413)
  if (Number(request.headers.get('content-length')) > maxBytes) throw tooLarge()
  if (!request.body) throw invalidBody()
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0
  let body = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maxBytes) throw tooLarge()
      body += decoder.decode(value, { stream: true })
    }
    const parsed: unknown = JSON.parse(body + decoder.decode())
    checkJson(parsed)
    return parsed
  } catch (error) {
    void reader.cancel().catch(() => {})
    if (error instanceof GonjaError) throw error
    throw invalidBody()
  } finally {
    reader.releaseLock()
  }
}

export async function parseOperation(
  action: Action,
  request: Request,
  maxBytes: number,
): Promise<Operation> {
  const result = schemas[action].safeParse(await readJson(request, maxBytes))
  if (!result.success) throw new GonjaError('INVALID_INPUT', 'Invalid parameters for this operation.')
  // Each schema is checked against its corresponding input type above.
  return { action, input: result.data } as Operation
}
