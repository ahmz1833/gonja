export const permissions = [
  'bucket:list',
  'object:read',
  'object:upload',
  'object:mutate',
  'object:delete',
  'link:presign',
  'link:share',
  'policy:read',
  'policy:write',
  'audit:read',
  'upload:cleanup',
] as const
export type Permission = (typeof permissions)[number]
export interface Actor {
  id: string
  label?: string
  permissions: readonly Permission[]
  allowedPrefixes?: readonly string[]
  allowedBuckets?: readonly Location[]
}
export interface Location {
  profileId: string
  bucket: string
}
export interface Target extends Location {
  key: string
}
export interface Bucket {
  name: string
  publicBaseUrl?: string
}
export interface Profile {
  id: string
  label?: string
  region: string
  endpoint?: string
  presignEndpoint?: string
  forcePathStyle?: boolean
  credentials?: { accessKeyId: string; secretAccessKey: string; sessionToken?: string }
  buckets: Bucket[]
}
export interface Session {
  actor: Actor
  profiles: Pick<Profile, 'id' | 'label' | 'buckets'>[]
  maxPresignTtlSeconds: number
}
export interface Asset extends Target {
  size: number
  lastModified: string
  etag: string
  contentType?: string
  publicUrl?: string
}
export type Fields = Record<string, string>
export interface Details extends Asset {
  metadata: Fields
  tags: Fields
  cacheControl?: string
}
export interface Listing {
  folders: string[]
  files: Asset[]
  cursor?: string
}
export interface ListInput extends Location {
  prefix: string
  search?: string
  sort?: 'name' | 'size' | 'date'
  order?: 'asc' | 'desc'
  cursor?: string
  limit?: number
}
export interface UploadInput extends Target {
  contentType: string
  size: number
  overwrite?: boolean
}
export interface UploadPart {
  partNumber: number
  etag: string
}
export interface Multipart extends Target {
  uploadId: string
}
export interface PendingUpload extends Multipart {
  initiated: string
}
export interface SignedPut {
  url: string
  headers: Fields
}
export interface MoveResult {
  moved: string[]
  failures: { key: string; message: string }[]
  nextAfter?: string
}
export interface Share extends Target {
  token: string
  createdAt: string
  createdBy: string
  expiresAt: string
  maxDownloads: number | null
  downloadCount: number
  revokedAt: string | null
  forceDownload: boolean
}
export interface AuditEvent extends Location {
  id: string
  actorId: string
  action: string
  at: string
  key?: string
  success: boolean
  detail?: Record<string, unknown>
}
export interface HistoryCursor {
  at: string
  id: string
}
export interface HistoryInput extends Location {
  prefix: string
  limit?: number
  before?: HistoryCursor
}
export interface StateStore {
  createShare(share: Share): Promise<void>
  getShare(token: string): Promise<Share | null>
  consumeShare(token: string, now: string): Promise<Share | null>
  revokeShare(token: string, now: string): Promise<boolean>
  listShares(location: Location, prefix: string, limit: number, before?: HistoryCursor): Promise<Share[]>
  audit(event: AuditEvent): Promise<void>
  listAudit(
    location: Location,
    prefix: string,
    limit: number,
    before?: HistoryCursor,
  ): Promise<AuditEvent[]>
  close?(): Promise<void>
}
export type Policy = Record<string, unknown> | null
export type PolicyChange =
  | { preset: 'private' | 'public' }
  | { preset: 'prefix'; prefix: string }
  | { preset: 'custom'; policy: Policy }
export interface PolicyPreview {
  before: Policy
  after: Policy
  diff: string
  revision: string
}
type Call<Input, Output> = { input: Input; output: Output }
export interface StorageApi {
  list: Call<ListInput, Listing>
  stat: Call<Target, Details>
  folder: Call<Target, void>
  remove: Call<Target, void>
  edit: Call<
    Target & { metadata?: Fields; tags?: Fields; contentType?: string; cacheControl?: string },
    Details
  >
  move: Call<Target & { destination: string; overwrite?: boolean }, Asset>
  moveFolder: Call<Target & { destination: string; after?: string; limit?: number }, MoveResult>
  signPut: Call<UploadInput, SignedPut>
  startMultipart: Call<UploadInput, { uploadId: string }>
  signPart: Call<Multipart & { partNumber: number; size: number }, SignedPut>
  finishMultipart: Call<Multipart & { parts: UploadPart[]; overwrite?: boolean }, Asset>
  abortMultipart: Call<Multipart, void>
  pending: Call<Location & { prefix: string; olderThanSeconds?: number }, PendingUpload[]>
  publicUrl: Call<Target, { url: string }>
  signGet: Call<
    Target & { ttlSeconds: number; forceDownload?: boolean; filename?: string },
    { url: string }
  >
  policy: Call<Location, { policy: Policy }>
  previewPolicy: Call<Location & { change: PolicyChange }, PolicyPreview>
  applyPolicy: Call<Location & { change: PolicyChange; revision: string }, PolicyPreview>
}
export interface Api extends StorageApi {
  session: Call<Record<string, never>, Session>
  preview: Call<Target, { url: string }>
  confirmUpload: Call<Target, Asset>
  createShare: Call<
    Target & { ttlSeconds: number; maxDownloads?: number; forceDownload?: boolean },
    Share & { url: string }
  >
  revokeShare: Call<{ token: string }, void>
  shares: Call<HistoryInput, (Share & { url: string })[]>
  audit: Call<HistoryInput, AuditEvent[]>
}
export type Action = keyof Api
export type Input<K extends Action> = Api[K]['input']
export type Output<K extends Action> = Api[K]['output']
export type StorageService = { [K in keyof StorageApi]: (input: Input<K>) => Promise<Output<K>> }
export class GonjaError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'GonjaError'
  }
}
