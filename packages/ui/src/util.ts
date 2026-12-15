import type { Asset, Location, Permission, Session, Target } from '@gonja/core/contracts'

export type Kind =
  | 'folder'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'text'
  | 'code'
  | 'archive'
  | 'sheet'
  | 'font'
  | 'other'

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  heic: 'image/heic',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  aac: 'audio/aac',
  opus: 'audio/opus',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  log: 'text/plain',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  jsx: 'text/javascript',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  sql: 'application/sql',
  sh: 'application/x-sh',
  py: 'text/x-python',
  zip: 'application/zip',
  gz: 'application/gzip',
  tgz: 'application/gzip',
  tar: 'application/x-tar',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  xz: 'application/x-xz',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
}

const CODE_EXT = new Set([
  'js',
  'mjs',
  'ts',
  'tsx',
  'jsx',
  'json',
  'html',
  'htm',
  'css',
  'xml',
  'yaml',
  'yml',
  'toml',
  'sql',
  'sh',
  'py',
])

export const isFolderKey = (key: string) => key.endsWith('/')

export function basename(key: string): string {
  const trimmed = key.endsWith('/') ? key.slice(0, -1) : key
  const index = trimmed.lastIndexOf('/')
  return index < 0 ? trimmed : trimmed.slice(index + 1)
}

export function parentPrefix(key: string): string {
  const trimmed = key.endsWith('/') ? key.slice(0, -1) : key
  const index = trimmed.lastIndexOf('/')
  return index < 0 ? '' : trimmed.slice(0, index + 1)
}

export function extension(name: string): string {
  const base = basename(name)
  const index = base.lastIndexOf('.')
  return index <= 0 ? '' : base.slice(index + 1).toLowerCase()
}

export function mimeOf(asset: Pick<Asset, 'key' | 'contentType'>): string {
  const type = asset.contentType?.split(';')[0]?.trim().toLowerCase()
  if (type && type !== 'application/octet-stream' && type !== 'binary/octet-stream') return type
  const ext = extension(asset.key)
  return Object.hasOwn(EXT_MIME, ext) ? EXT_MIME[ext]! : (type ?? '')
}

export function kindOf(asset: Pick<Asset, 'key' | 'contentType'>): Kind {
  if (isFolderKey(asset.key)) return 'folder'
  const ext = extension(asset.key)
  const mime = mimeOf(asset)
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('font/')) return 'font'
  if (CODE_EXT.has(ext)) return 'code'
  if (mime.startsWith('text/')) return 'text'
  if (/zip|gzip|tar|rar|7z|xz|compressed/.test(mime)) return 'archive'
  if (/spreadsheet|excel|csv/.test(mime)) return 'sheet'
  return 'other'
}

/** Image formats browsers render reliably as thumbnails. */
export function canThumbnail(asset: Pick<Asset, 'key' | 'contentType' | 'size'>): boolean {
  const mime = mimeOf(asset)
  return (
    /^image\/(png|jpe?g|gif|webp|avif|svg\+xml|bmp|x-icon|vnd\.microsoft\.icon)$/.test(mime) &&
    asset.size > 0 &&
    asset.size < 40 * 1024 * 1024
  )
}

export function isTextual(asset: Pick<Asset, 'key' | 'contentType'>): boolean {
  const kind = kindOf(asset)
  if (kind === 'text' || kind === 'code') return true
  const mime = mimeOf(asset)
  return /json|xml|yaml|javascript|csv|markdown|toml|sql|x-sh/.test(mime)
}

/** Matches an asset against an HTML `accept`-style list (MIME types, wildcards and extensions). */
export function matchesAccept(asset: Pick<Asset, 'key' | 'contentType'>, accept?: string): boolean {
  if (!accept?.trim()) return true
  const mime = mimeOf(asset)
  const ext = extension(asset.key)
  return accept
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .some((token) => {
      if (token.startsWith('.')) return ext === token.slice(1)
      if (token === '*' || token === '*/*') return true
      if (token.endsWith('/*')) return mime.startsWith(token.slice(0, -1))
      return mime === token
    })
}

export function matchesAcceptFile(file: File, accept?: string): boolean {
  return matchesAccept({ key: file.name, contentType: file.type }, accept)
}

export function sameLocation(a?: Location | null, b?: Location | null): boolean {
  return !!a && !!b && a.profileId === b.profileId && a.bucket === b.bucket
}

export function targetOf(location: Location, key: string): Target {
  return { profileId: location.profileId, bucket: location.bucket, key }
}

export function hasPermission(session: Session | null, permission: Permission): boolean {
  return !!session?.actor.permissions.includes(permission)
}

export function isScoped(session: Session | null): boolean {
  return !!session?.actor.allowedPrefixes?.length
}

/** Prefixes the actor may browse; `['']` for unscoped actors. */
export function scopeRoots(session: Session | null): string[] {
  const roots = session?.actor.allowedPrefixes?.filter((p) => p === '' || p.endsWith('/')) ?? []
  return roots.length ? roots : ['']
}

export function rootFor(prefix: string, roots: string[]): string | null {
  let best: string | null = null
  for (const root of roots)
    if (prefix.startsWith(root) && (best === null || root.length > best.length)) best = root
  return best
}

export function availableLocations(
  session: Session | null,
): (Location & { profileLabel: string; publicBaseUrl?: string })[] {
  if (!session) return []
  const allowed = session.actor.allowedBuckets
  const out: (Location & { profileLabel: string; publicBaseUrl?: string })[] = []
  for (const profile of session.profiles) {
    for (const bucket of profile.buckets) {
      if (
        allowed?.length &&
        !allowed.some((a) => a.profileId === profile.id && a.bucket === bucket.name)
      )
        continue
      out.push({
        profileId: profile.id,
        bucket: bucket.name,
        profileLabel: profile.label ?? profile.id,
        publicBaseUrl: bucket.publicBaseUrl,
      })
    }
  }
  return out
}

export interface ErrorInfo {
  code: string
  message: string
  status: number
  aborted: boolean
}

export function errorInfo(error: unknown): ErrorInfo {
  const e = error as { name?: string; code?: unknown; message?: unknown; status?: unknown } | null
  const aborted = e?.name === 'AbortError' || e?.code === 'ABORTED'
  return {
    code: typeof e?.code === 'string' ? e.code : 'ERROR',
    message: typeof e?.message === 'string' && e.message ? e.message : String(error),
    status: typeof e?.status === 'number' ? e.status : 0,
    aborted,
  }
}

export function isConflict(error: unknown): boolean {
  const info = errorInfo(error)
  return info.status === 409 || /CONFLICT|EXISTS/i.test(info.code)
}

export function isNotFound(error: unknown): boolean {
  const info = errorInfo(error)
  return info.status === 404 || /NOT_?FOUND|NO_SUCH/i.test(info.code)
}

/** Runs async work with a fixed concurrency. */
export function limiter(max: number) {
  let active = 0
  const queue: (() => void)[] = []
  const next = () => {
    if (active >= max) return
    const run = queue.shift()
    if (run) {
      active++
      run()
    }
  }
  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push(() => {
        task()
          .then(resolve, reject)
          .finally(() => {
            active--
            next()
          })
      })
      next()
    })
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

export function validName(name: string): boolean {
  const trimmed = name.trim()
  return (
    !!trimmed &&
    trimmed !== '.' &&
    trimmed !== '..' &&
    !trimmed.includes('/') &&
    !/[\u0000-\u001f\u007f]/.test(trimmed)
  )
}

export async function copyText(text: string, container?: Node | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
      ;(container ?? document.body).appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

export function triggerDownload(url: string, filename?: string) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.rel = 'noopener'
  if (filename) anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

/** Detects statements that grant anonymous principals write or delete access. */
export function policyRisk(policy: unknown): { publicRead: boolean; publicWrite: boolean } {
  const result = { publicRead: false, publicWrite: false }
  const statements = (policy as { Statement?: unknown } | null)?.Statement
  const list = Array.isArray(statements) ? statements : statements ? [statements] : []
  for (const raw of list) {
    const statement = raw as { Effect?: string; Principal?: unknown; Action?: unknown }
    if (statement.Effect !== 'Allow') continue
    const principal = statement.Principal
    const anonymous =
      principal === '*' ||
      (typeof principal === 'object' &&
        principal !== null &&
        [].concat((principal as { AWS?: never }).AWS ?? []).some((value: string) => value === '*'))
    if (!anonymous) continue
    const actions = ([] as string[])
      .concat((statement.Action as string | string[] | undefined) ?? [])
      .map((a) => a.toLowerCase())
    for (const action of actions) {
      if (action === 's3:*' || action === '*' || /put|delete|write|abort|restore/.test(action))
        result.publicWrite = true
      if (action === 's3:*' || action === '*' || /get|list/.test(action)) result.publicRead = true
    }
  }
  return result
}
