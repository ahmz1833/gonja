import {
  GonjaError,
  type Action,
  type Input,
  type Output,
  type SignedPut,
  type Target,
  type UploadPart,
} from '@gonja/core/contracts'
import type { ClientOptions, GonjaClient, Locale } from './contracts.js'
import { selectedAsset } from './selected.js'

const MiB = 1024 * 1024

function put(signed: SignedPut, data: Blob, progress: (bytes: number) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    signal?.throwIfAborted()
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    xhr.open('PUT', signed.url)
    for (const [name, value] of Object.entries(signed.headers)) {
      if (name.toLowerCase() !== 'content-length') xhr.setRequestHeader(name, value)
    }
    xhr.upload.onprogress = (event) => progress(event.loaded)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader('ETag') ?? '')
      else if (xhr.status === 412 || xhr.status === 409)
        reject(new GonjaError('CONFLICT', 'An object already exists at this key.', 409))
      else reject(new GonjaError('UPLOAD_FAILED', 'Storage rejected the upload.', xhr.status))
    }
    xhr.onerror = () =>
      reject(new GonjaError('NETWORK', 'Could not reach storage. Check the bucket CORS settings.', 0))
    xhr.onabort = () => reject(signal?.reason ?? new DOMException('Upload canceled', 'AbortError'))
    xhr.onloadend = () => signal?.removeEventListener('abort', abort)
    signal?.addEventListener('abort', abort, { once: true })
    xhr.send(data)
  })
}

function checkLocale(locale: unknown): asserts locale is Locale {
  if (locale !== 'en' && locale !== 'fa') throw new RangeError(`Unsupported locale: ${String(locale)}`)
}

function onlyTarget({ profileId, bucket, key }: Target): Target {
  return { profileId, bucket, key }
}

export function createClient(options: ClientOptions): GonjaClient {
  const base = options.baseUrl.replace(/\/+$/, '')
  const threshold = options.multipartThreshold ?? 16 * MiB
  const partSize = options.partSize ?? 8 * MiB
  const concurrency = options.concurrency ?? 3
  if (
    !Number.isSafeInteger(partSize) ||
    partSize < 5 * MiB ||
    partSize > 5 * 1024 * MiB ||
    !Number.isSafeInteger(threshold) ||
    threshold < 1 ||
    threshold > 5 * 1024 * MiB ||
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 12
  )
    throw new RangeError('Invalid multipart configuration')
  let locale: Locale = options.locale ?? 'en'
  checkLocale(locale)
  const listeners = new Set<(locale: Locale) => void>()

  async function request<K extends Action>(
    action: K,
    input: Input<K>,
    signal?: AbortSignal,
  ): Promise<Output<K>> {
    const headers = new Headers(
      typeof options.headers === 'function' ? await options.headers() : options.headers,
    )
    headers.set('Content-Type', 'application/json')
    const response = await fetch(base + '/' + action, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal,
      credentials: 'same-origin',
      redirect: 'error',
    })
    const body = await response.json().catch(() => {
      throw new GonjaError('INVALID_RESPONSE', 'Expected a JSON response from Gonja.', response.status)
    })
    if (!response.ok)
      throw new GonjaError(
        body?.error?.code ?? 'REQUEST_FAILED',
        body?.error?.message ?? 'Gonja request failed.',
        response.status,
      )
    return body
  }

  const client: GonjaClient = {
    options,
    get locale() {
      return locale
    },
    setLocale(next) {
      checkLocale(next)
      if (next === locale) return
      locale = next
      for (const listener of [...listeners]) {
        try {
          listener(next)
        } catch (error) {
          // A failing host listener must not keep mounted surfaces on the old locale.
          queueMicrotask(() => {
            throw error
          })
        }
      }
    },
    onLocaleChange(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    request,
    async upload(file, onProgress, config = {}) {
      const { signal, overwrite } = config
      signal?.throwIfAborted()
      let profileId = config.profileId ?? options.location?.profileId
      let bucket = config.bucket ?? options.location?.bucket
      let prefix = options.prefix
      if (!profileId || !bucket) {
        const session = await request('session', {}, signal)
        const profile = session.profiles.find(
          (p) =>
            (!profileId || p.id === profileId) && p.buckets.some((b) => !bucket || b.name === bucket),
        )
        if (!profile) throw new GonjaError('NO_BUCKET', 'No matching bucket is available.', 403)
        profileId = profile.id
        bucket ??= profile.buckets[0].name
        prefix ??= session.actor.allowedPrefixes?.[0]
      }
      const target = { profileId, bucket, key: config.key ?? (prefix ?? '') + file.name }
      const input = {
        ...target,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        overwrite,
      }
      onProgress?.(0)
      let last = 0
      function report(bytes: number) {
        const value = Math.min(99, Math.floor((bytes * 100) / Math.max(1, file.size)))
        if (value > last) {
          last = value
          onProgress?.(value)
        }
      }
      if (file.size < threshold) {
        const signed = await request('signPut', input, signal)
        await put(signed, file, report, signal)
        const asset = await request('confirmUpload', target)
        onProgress?.(100)
        return selectedAsset({ ...asset, contentType: asset.contentType || input.contentType })
      }

      // Keep the initiation response so a cancellation can still release the upload ID.
      const { uploadId } = await request('startMultipart', input)
      const multipart = { ...target, uploadId }
      const stop = new AbortController()
      const active = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
      const stride = Math.max(partSize, Math.ceil(file.size / 10000))
      const count = Math.ceil(file.size / stride)
      const parts: UploadPart[] = new Array(count)
      const loaded = new Array<number>(count).fill(0)
      let total = 0
      let next = 0
      async function worker() {
        while (next < count) {
          active.throwIfAborted()
          const i = next++
          const chunk = file.slice(i * stride, (i + 1) * stride)
          const partNumber = i + 1
          const signed = await request(
            'signPart',
            { ...multipart, partNumber, size: chunk.size },
            active,
          )
          const progress = (n: number) => {
            total += n - loaded[i]
            loaded[i] = n
            report(total)
          }
          const etag = await put(signed, chunk, progress, active)
          if (!etag)
            throw new GonjaError('CORS_ETAG', 'Expose ETag in the bucket CORS configuration.', 502)
          parts[i] = { partNumber, etag }
          progress(chunk.size)
        }
      }
      try {
        await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker))
        active.throwIfAborted()
        const result = await request('finishMultipart', { ...multipart, parts, overwrite })
        onProgress?.(100)
        return selectedAsset({ ...result, contentType: result.contentType || input.contentType })
      } catch (error) {
        stop.abort()
        await request('abortMultipart', multipart, AbortSignal.timeout(15000)).catch(() => {})
        throw error
      }
    },
    async openPicker(settings) {
      const { openPicker } = await import('./explorer.js')
      return openPicker(client, settings)
    },
    async resolveUrl(asset, { mode = 'preview', ttlSeconds = 300, forceDownload = false } = {}) {
      const target = onlyTarget(asset)
      if (mode === 'public') return (await request('publicUrl', target)).url
      if (mode === 'signed')
        return (await request('signGet', { ...target, ttlSeconds, forceDownload })).url
      return (await request('preview', target)).url
    },
  }
  return client
}
