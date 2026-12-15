import { HeadObjectCommand, S3Client, type HeadObjectOutput } from '@aws-sdk/client-s3'
import { GonjaError, type Asset, type Location, type Profile } from './contracts.js'
import { check, encodedKey, flag, record } from './validation.js'

export interface Context extends Location {
  client: S3Client
  presignClient: S3Client
  customEndpoint: boolean
  writing: Set<string>
  publicBaseUrl?: string
}

function baseUrl(value: string) {
  check(
    typeof value === 'string' &&
      /^https?:\/\//i.test(value) &&
      URL.canParse(value) &&
      !/[?#\\\s]/.test(value),
    'Expected an absolute HTTP(S) URL without query or fragment.',
  )
  const url = new URL(value)
  check(!url.username && !url.password, 'URLs must not include credentials.')
  return url.href.replace(/\/+$/, '')
}

export function registry(profiles: Profile[]) {
  check(Array.isArray(profiles) && profiles.length, 'At least one profile is required.')
  const locations = new Map<string, Map<string, Context>>()
  for (const profile of profiles) {
    check(record(profile), 'Invalid profile.')
    const { id, region, endpoint, presignEndpoint, forcePathStyle, credentials, buckets, label } =
      profile
    check(
      typeof id === 'string' && /^[\w.-]+$/.test(id) && !locations.has(id),
      'Invalid or duplicate profile ID.',
    )
    check(label === undefined || typeof label === 'string', 'Invalid profile label.')
    check(typeof region === 'string' && /^[a-z0-9-]+$/.test(region), 'Invalid region.')
    if (credentials !== undefined) {
      check(
        record(credentials) &&
          typeof credentials.accessKeyId === 'string' &&
          credentials.accessKeyId.trim() &&
          typeof credentials.secretAccessKey === 'string' &&
          credentials.secretAccessKey.trim() &&
          (credentials.sessionToken === undefined ||
            (typeof credentials.sessionToken === 'string' && credentials.sessionToken.trim())),
        'Incomplete storage credentials.',
      )
    }
    if (forcePathStyle !== undefined) flag(forcePathStyle)
    const config = {
      region,
      endpoint: endpoint === undefined ? undefined : baseUrl(endpoint),
      forcePathStyle,
      credentials: credentials && { ...credentials },
      // The browser supplies Content-Length from the Blob. Do not sign
      // an SDK-generated CRC32 of the presigner's empty request body.
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
    }
    const client = new S3Client(config)
    const presignClient =
      presignEndpoint === undefined
        ? client
        : new S3Client({ ...config, endpoint: baseUrl(presignEndpoint) })
    check(Array.isArray(buckets) && buckets.length, 'A profile must have at least one bucket.')
    const mapped = new Map<string, Context>()
    for (const item of buckets) {
      check(record(item), 'Invalid bucket.')
      const { name, publicBaseUrl } = item
      check(
        typeof name === 'string' &&
          /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name) &&
          !name.includes('..') &&
          !/^\d+\.\d+\.\d+\.\d+$/.test(name) &&
          !mapped.has(name),
        'Invalid or duplicate bucket.',
      )
      mapped.set(name, {
        client,
        presignClient,
        customEndpoint: endpoint !== undefined,
        writing: new Set(),
        profileId: id,
        bucket: name,
        publicBaseUrl: publicBaseUrl === undefined ? undefined : baseUrl(publicBaseUrl),
      })
    }
    locations.set(id, mapped)
  }
  return (input: Location): Context => {
    check(record(input), 'Expected an object.')
    const context = locations.get(input.profileId)?.get(input.bucket)
    if (!context) throw new GonjaError('UNKNOWN_LOCATION', 'Unknown storage profile or bucket.', 404)
    return context
  }
}

export function storageError(error: unknown): GonjaError {
  if (error instanceof GonjaError) return error
  const cause = { cause: error }
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } } | undefined
  const status = e?.$metadata?.httpStatusCode
  if (status === 404 || e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.name === 'NoSuchUpload')
    return new GonjaError('NOT_FOUND', 'The storage resource was not found.', 404, cause)
  if (status === 409 || status === 412 || e?.name === 'PreconditionFailed')
    return new GonjaError('CONFLICT', 'The destination exists or the object changed.', 409, cause)
  if (status === 403 || status === 401 || e?.name === 'AccessDenied')
    return new GonjaError('ACCESS_DENIED', 'The storage provider denied access.', 403, cause)
  if (status === 501 || e?.name === 'NotImplemented')
    return new GonjaError(
      'UNSUPPORTED',
      'The storage provider does not support this operation.',
      501,
      cause,
    )
  if (e?.name === 'InvalidTag')
    return new GonjaError(
      'INVALID_TAG',
      'The storage provider rejected an object tag. Check its characters and length.',
      400,
      cause,
    )
  if (status === 400)
    return new GonjaError('S3_REJECTED', 'The storage provider rejected the request.', 400, cause)
  return new GonjaError(
    'STORAGE_ERROR',
    'The storage provider could not complete the request.',
    502,
    cause,
  )
}

export function verified(condition: unknown): asserts condition {
  if (!condition)
    throw new GonjaError('VERIFICATION_FAILED', 'Could not verify the storage provider response.', 502)
}

export function publicLink(ctx: Context, key: string) {
  return ctx.publicBaseUrl ? ctx.publicBaseUrl + '/' + encodedKey(key) : undefined
}

export function target({ profileId, bucket }: Context, key: string) {
  return { profileId, bucket, key }
}

export function asset(
  ctx: Context,
  key: string,
  data: Pick<HeadObjectOutput, 'ContentLength' | 'ETag' | 'LastModified' | 'ContentType'>,
): Asset {
  const { ContentLength, ETag, LastModified, ContentType } = data
  verified(
    typeof ContentLength === 'number' &&
      Number.isSafeInteger(ContentLength) &&
      ContentLength >= 0 &&
      ETag &&
      ETag !== '*' &&
      ETag !== '""' &&
      LastModified &&
      Number.isFinite(LastModified.getTime()),
  )
  return {
    ...target(ctx, key),
    size: ContentLength,
    etag: ETag,
    lastModified: LastModified.toISOString(),
    contentType: ContentType,
    publicUrl: publicLink(ctx, key),
  }
}

export async function head(ctx: Context, key: string) {
  return ctx.client.send(new HeadObjectCommand({ Bucket: ctx.bucket, Key: key }))
}

export async function unoccupied(ctx: Context, key: string) {
  try {
    await head(ctx, key)
  } catch (error) {
    if (storageError(error).status === 404) return
    throw error
  }
  throw new GonjaError('CONFLICT', 'The destination already exists.', 409)
}

// Some S3-compatible services ignore If-Match on DeleteObject. Prevent
// overlapping mutations through this instance during the final recheck.
export async function writing<T>(ctx: Context, keys: string[], operation: () => Promise<T>) {
  if (keys.some((key) => ctx.writing.has(key))) {
    throw new GonjaError('CONFLICT', 'Another change is in progress for this object.', 409)
  }
  for (const key of keys) ctx.writing.add(key)
  try {
    return await operation()
  } finally {
    for (const key of keys) ctx.writing.delete(key)
  }
}
