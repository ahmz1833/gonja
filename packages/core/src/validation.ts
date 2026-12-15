import { GonjaError, type Fields } from './contracts.js'

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new GonjaError('INVALID_INPUT', message)
}

export function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

// Refuse ambiguous names instead of normalizing the key used for authorization.
// A literal percent is fine. Encoded separators, control bytes and dot segments
// can acquire a different meaning when a proxy or browser decodes the URL.
const unsafeCharacters = /[\\\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u
function unsafeSegment(part: string): boolean {
  while (true) {
    if (
      !part ||
      part !== part.trim() ||
      part === '.' ||
      part === '..' ||
      unsafeCharacters.test(part) ||
      part.includes('/')
    )
      return true
    // Check nested and mixed ASCII escapes too. Each pass strictly
    // shortens the segment or terminates. Never use this value as an S3 key.
    const decoded = part.replace(/%([0-7][a-f0-9])/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    if (decoded === part) return false
    part = decoded
  }
}

export function safeKey(key: string) {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    Buffer.byteLength(key) <= 1024 &&
    !key.replace(/\/$/, '').split('/').some(unsafeSegment)
  )
}

export function validateKey(key: string, allowEmpty = false): void {
  if (key === '' && allowEmpty === true) return
  if (!safeKey(key)) throw new GonjaError('INVALID_KEY', 'Invalid or ambiguous object key.')
}

export function validatePrefix(prefix: string): void {
  validateKey(prefix, true)
  if (prefix && !prefix.endsWith('/')) throw new GonjaError('INVALID_PREFIX', 'A prefix must end in /.')
}

export function folderKey(key: string) {
  validatePrefix(key)
  check(key !== '', 'A folder key is required.')
}

export function fileKey(key: string) {
  validateKey(key)
  check(!key.endsWith('/'), 'A file key cannot end in /.')
}

export function integer(n: number, min: number, max: number, name: string): number {
  check(
    Number.isSafeInteger(n) && n >= min && n <= max,
    `${name} must be an integer from ${min} to ${max}.`,
  )
  return n
}

export function flag(value: boolean | undefined): boolean {
  check(value === undefined || typeof value === 'boolean', 'Expected a boolean.')
  return value === true
}

export function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  )
}

export function encodedKey(key: string) {
  return key.split('/').map(encode).join('/')
}

export function header(value: string): string {
  check(
    typeof value === 'string' && /^[ -~]{0,2048}$/.test(value) && value === value.trim(),
    'Header values must contain only printable ASCII without surrounding whitespace.',
  )
  return value
}

export function mime(value: string): string {
  check(
    /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:\s*;\s*.+)?$/i.test(header(value)),
    'Invalid content type.',
  )
  return value
}

export function metadataFields(fields: Fields): Fields {
  check(record(fields), 'Expected a metadata object.')
  const entries = Object.entries(fields)
  const normalized = new Map<string, string>()
  let length = 0
  for (const [name, value] of entries) {
    const key = name.toLowerCase()
    check(
      /^[a-z0-9][a-z0-9._-]*$/.test(key) && !normalized.has(key),
      'Invalid or duplicate metadata key.',
    )
    length += key.length + header(value).length
    normalized.set(key, value)
  }
  check(length <= 2048, 'Metadata exceeds 2 KiB.')
  return Object.fromEntries(normalized)
}

export function tagFields(fields: Fields) {
  check(record(fields), 'Expected a tags object.')
  const entries = Object.entries(fields)
  check(entries.length <= 10, 'S3 allows at most 10 object tags.')
  const chars = /^[\p{L}\p{N}\p{Z}_.:/=+@-]*$/u
  return entries.map(([Key, Value]) => {
    check(
      Key.length > 0 &&
        Key.length <= 128 &&
        !/^aws:/i.test(Key) &&
        chars.test(Key) &&
        typeof Value === 'string' &&
        Value.length <= 256 &&
        chars.test(Value),
      'Invalid object tag.',
    )
    return { Key, Value }
  })
}
