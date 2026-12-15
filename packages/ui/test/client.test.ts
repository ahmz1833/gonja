import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Asset } from '@gonja/core/contracts'
import { createClient } from '../src/client.js'
import { describeAssets, selectedAsset } from '../src/selected.js'
import type { GonjaClient } from '../src/contracts.js'

const base: Asset = {
  profileId: 'local',
  bucket: 'public-assets',
  key: 'images/cover.png',
  size: 2048,
  lastModified: '2026-01-02T03:04:05.000Z',
  etag: '"abc"',
}

describe('client locale', () => {
  it('defaults to English and starts from the configured locale', () => {
    expect(createClient({ baseUrl: '/api' }).locale).toBe('en')
    expect(createClient({ baseUrl: '/api', locale: 'fa' }).locale).toBe('fa')
  })

  it('notifies listeners once per change and stops after unsubscribe', () => {
    const client = createClient({ baseUrl: '/api' })
    const seen: string[] = []
    const off = client.onLocaleChange((locale) => seen.push(locale))
    client.setLocale('fa')
    client.setLocale('fa')
    expect(client.locale).toBe('fa')
    off()
    client.setLocale('en')
    expect(seen).toEqual(['fa'])
    expect(client.locale).toBe('en')
  })

  it('keeps notifying other listeners when one throws or unsubscribes mid-dispatch', async () => {
    const client = createClient({ baseUrl: '/api' })
    const seen: string[] = []
    const thrown = new Promise<unknown>((resolve) => {
      const original = globalThis.queueMicrotask
      vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((task) =>
        original(() => {
          try {
            task()
          } catch (error) {
            resolve(error)
          }
        }),
      )
    })
    const offSelf: () => void = client.onLocaleChange(() => offSelf())
    client.onLocaleChange(() => {
      throw new Error('host listener failed')
    })
    client.onLocaleChange((locale) => seen.push(locale))
    client.setLocale('fa')
    expect(seen).toEqual(['fa'])
    expect(await thrown).toMatchObject({ message: 'host listener failed' })
    vi.restoreAllMocks()
  })

  it('rejects unsupported locales', () => {
    expect(() => createClient({ baseUrl: '/api', locale: 'de' as never })).toThrow(RangeError)
    const client = createClient({ baseUrl: '/api' })
    expect(() => client.setLocale('en-US' as never)).toThrow(RangeError)
    expect(client.locale).toBe('en')
  })
})

describe('selected assets', () => {
  it('adds mimeType from the content type and keeps size and publicUrl', () => {
    const asset = selectedAsset({
      ...base,
      contentType: 'image/png',
      publicUrl: 'https://cdn.example/images/cover.png',
    })
    expect(asset).toEqual({
      ...base,
      contentType: 'image/png',
      mimeType: 'image/png',
      publicUrl: 'https://cdn.example/images/cover.png',
    })
  })

  it('falls back to application/octet-stream and drops extra detail fields', () => {
    const asset = selectedAsset({ ...base, metadata: { a: 'b' } } as Asset)
    expect(asset.mimeType).toBe('application/octet-stream')
    expect(asset).not.toHaveProperty('metadata')
    expect(asset).not.toHaveProperty('publicUrl')
    expect(asset.size).toBe(2048)
  })

  it('stats listed assets that lack a content type and tolerates failures', async () => {
    const request = vi.fn(async (_action: string, input: { key: string }) => {
      if (input.key === 'broken.bin') throw new Error('forbidden')
      return {
        ...base,
        key: input.key,
        contentType: 'image/webp',
        publicUrl: 'https://cdn.example/' + input.key,
        metadata: {},
        tags: {},
      }
    })
    const client = { request } as unknown as GonjaClient
    const [listed, known, broken] = await describeAssets(client, [
      { ...base, key: 'a.webp' },
      { ...base, key: 'b.txt', contentType: 'text/plain' },
      { ...base, key: 'broken.bin' },
    ])
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenCalledWith('stat', {
      profileId: base.profileId,
      bucket: base.bucket,
      key: 'a.webp',
    })
    expect(listed).toMatchObject({ mimeType: 'image/webp', publicUrl: 'https://cdn.example/a.webp' })
    expect(listed).not.toHaveProperty('metadata')
    expect(known!.mimeType).toBe('text/plain')
    expect(broken!.mimeType).toBe('application/octet-stream')
  })
})

describe('upload results', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubStorage(confirmed: Partial<Asset>) {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const action = url.split('/').pop()!
        calls.push(action)
        const input = JSON.parse(String(init.body))
        const body =
          action === 'signPut'
            ? { url: 'https://s3.example/put', headers: { 'content-type': input.contentType } }
            : { ...base, key: input.key, ...confirmed }
        return new Response(JSON.stringify(body), { status: 200 })
      }),
    )
    class FakeXhr {
      status = 200
      upload: { onprogress?: (event: { loaded: number }) => void } = {}
      onload?: () => void
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return '"etag"'
      }
      send(data: Blob) {
        queueMicrotask(() => {
          this.upload.onprogress?.({ loaded: data.size })
          this.onload?.()
        })
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    return calls
  }

  it('returns a SelectedAsset with mimeType, size and publicUrl', async () => {
    const calls = stubStorage({
      contentType: 'image/png',
      publicUrl: 'https://cdn.example/uploads/cover.png',
    })
    const client = createClient({
      baseUrl: '/api/gonja',
      location: { profileId: 'local', bucket: 'public-assets' },
      prefix: 'uploads/',
    })
    const progress: number[] = []
    const file = new File([new Uint8Array(2048)], 'cover.png', { type: 'image/png' })
    const asset = await client.upload(file, (value) => progress.push(value))
    expect(calls).toEqual(['signPut', 'confirmUpload'])
    expect(asset).toMatchObject({
      key: 'uploads/cover.png',
      size: 2048,
      contentType: 'image/png',
      mimeType: 'image/png',
      publicUrl: 'https://cdn.example/uploads/cover.png',
    })
    expect(progress.at(-1)).toBe(100)
  })

  it('uses the uploaded file type when storage reports none', async () => {
    stubStorage({})
    const client = createClient({
      baseUrl: '/api/gonja',
      location: { profileId: 'local', bucket: 'public-assets' },
    })
    const typed = await client.upload(new File(['# hi'], 'notes.md', { type: 'text/markdown' }))
    expect(typed.mimeType).toBe('text/markdown')
    const untyped = await client.upload(new File(['raw'], 'blob'))
    expect(untyped.mimeType).toBe('application/octet-stream')
    expect(untyped).not.toHaveProperty('publicUrl')
  })
})
