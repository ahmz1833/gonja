import { filenames } from '../../../tests/fixtures/filenames.js'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { CreateBucketCommand, DeleteBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { permissions, type Action, type Actor, type Input, type Output } from '@gonja/core/contracts'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createHandler, createMemoryStore } from '../src/index.js'

const config = {
  region: 'us-east-1',
  endpoint: 'http://127.0.0.1:19000',
  forcePathStyle: true,
  credentials: { accessKeyId: 'gonja-local', secretAccessKey: 'gonja-local-secret' },
}
const presignEndpoint = 'http://localhost:19000'
const client = new S3Client(config)
const bucket = 'gonja-handler-' + randomUUID()
const location = { profileId: 'local', bucket }
const admin: Actor = { id: 'admin', permissions }
const base = 'http://127.0.0.1:4310/api/gonja'
const store = createMemoryStore()
const handle = createHandler({
  profiles: [
    {
      ...config,
      presignEndpoint,
      id: location.profileId,
      buckets: [{ name: bucket, publicBaseUrl: config.endpoint + '/' + bucket }],
    },
  ],
  store,
  shareBaseUrl: base + '/s',
  resolveActor: async () => admin,
  resolveShareCreator: async (id) => (id === admin.id ? admin : null),
})

function post<K extends Action>(action: K, input: Input<K>) {
  return handle(
    new Request(base + '/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  )
}
async function call<K extends Action>(action: K, input: Input<K>): Promise<Output<K>> {
  const response = await post(action, input)
  const result = await response.json()
  expect(response.status, action + ' ' + (result?.error?.code ?? '')).toBe(200)
  return result
}

beforeAll(async () => {
  await client.send(new CreateBucketCommand({ Bucket: bucket }))
})
afterAll(async () => {
  try {
    await client.send(new DeleteBucketCommand({ Bucket: bucket }))
  } finally {
    client.destroy()
  }
})

it('serves short signed redirects for a private object and audits grants, access and revocations', async () => {
  const target = { ...location, key: filenames.restricted }
  const payload = 'test data'
  const signed = await call('signPut', { ...target, contentType: 'text/plain', size: payload.length })
  const uploaded = await fetch(signed.url, { method: 'PUT', body: payload, headers: signed.headers })
  expect(uploaded.ok).toBe(true)
  try {
    const asset = await call('confirmUpload', target)
    expect(asset).toMatchObject({ ...target, size: payload.length })
    const permanent = await call('publicUrl', target)
    expect((await fetch(permanent.url)).status).toBe(403)
    const presign = await call('signGet', { ...target, ttlSeconds: 120 })
    expect(await (await fetch(presign.url)).text()).toBe(payload)
    const preview = await call('preview', target)
    expect(new URL(preview.url).origin).toBe(presignEndpoint)
    expect(new URL(preview.url).searchParams.get('X-Amz-Expires')).toBe('60')
    expect(await (await fetch(preview.url)).text()).toBe(payload)
    const capped = await call('createShare', {
      ...target,
      ttlSeconds: 3600,
      maxDownloads: 1,
      forceDownload: true,
    })
    const redemption = await handle(new Request(capped.url))
    expect(redemption.status).toBe(302)
    const redirect = new URL(redemption.headers.get('Location')!)
    expect(redirect.origin).toBe(presignEndpoint)
    expect(redirect.searchParams.get('X-Amz-Expires')).toBe('60')
    const file = await fetch(redirect)
    expect(file.headers.get('Content-Disposition')).toContain('attachment')
    expect(await file.text()).toBe(payload)
    expect((await handle(new Request(capped.url))).status).toBe(410)
    const revocable = await call('createShare', { ...target, ttlSeconds: 3600 })
    expect((await handle(new Request(revocable.url))).status).toBe(302)
    await call('revokeShare', { token: revocable.token })
    expect((await handle(new Request(revocable.url))).status).toBe(410)
    const expiring = await call('createShare', { ...target, ttlSeconds: 1 })
    await delay(Math.max(0, Date.parse(expiring.expiresAt) - Date.now()) + 20)
    expect((await handle(new Request(expiring.url))).status).toBe(410)
    const scoped = { ...location, prefix: 'private/' }
    const shares = await call('shares', scoped)
    expect(shares.find((s) => s.token === capped.token)?.downloadCount).toBe(1)
    expect(shares.find((s) => s.token === revocable.token)?.revokedAt).toBeTruthy()
    const audit = await call('audit', scoped)
    for (const action of [
      'signPut',
      'confirmUpload',
      'publicUrl',
      'signGet',
      'preview',
      'createShare',
      'revokeShare',
    ]) {
      expect(audit).toContainEqual(
        expect.objectContaining({ key: target.key, actorId: admin.id, success: true, action }),
      )
    }
    expect(audit.filter((e) => e.action === 'accessShare' && e.success)).toHaveLength(2)
    expect(audit.filter((e) => e.action === 'accessShare' && !e.success)).toHaveLength(3)
    expect(JSON.stringify(audit)).not.toContain(capped.token)
  } finally {
    await call('remove', target)
  }
})

it('lists and aborts a pending upload through the cleanup endpoint', async () => {
  const target = { ...location, key: 'pending/asset.bin' }
  const { uploadId } = await call('startMultipart', {
    ...target,
    contentType: 'application/octet-stream',
    size: 10,
  })
  const scoped = { ...location, prefix: 'pending/' }
  try {
    const pending = await call('pending', scoped)
    expect(pending).toContainEqual(expect.objectContaining({ ...target, uploadId }))
  } finally {
    await call('abortMultipart', { ...target, uploadId })
  }
  expect(await call('pending', scoped)).toEqual([])
  const audit = await call('audit', scoped)
  expect(audit).toContainEqual(
    expect.objectContaining({ action: 'abortMultipart', key: target.key, success: true }),
  )
  expect(JSON.stringify(audit)).not.toContain(uploadId)
})

it('audits policy previews, writes and rejected stale revisions on an isolated bucket', async () => {
  const change = { preset: 'prefix', prefix: 'published/' } as const
  expect((await call('policy', location)).policy).toBeNull()
  const { revision } = await call('previewPolicy', { ...location, change })
  await call('applyPolicy', { ...location, change, revision })
  try {
    expect((await call('policy', location)).policy).not.toBeNull()
    expect((await post('applyPolicy', { ...location, change, revision })).status).toBe(409)
    const audit = await call('audit', { ...location, prefix: '' })
    expect(audit).toContainEqual(expect.objectContaining({ action: 'policy', success: true }))
    expect(audit).toContainEqual(expect.objectContaining({ action: 'previewPolicy', success: true }))
    expect(audit).toContainEqual(
      expect.objectContaining({
        action: 'applyPolicy',
        success: true,
        detail: expect.objectContaining({ preset: 'prefix', prefix: change.prefix }),
      }),
    )
    expect(audit).toContainEqual(
      expect.objectContaining({
        action: 'applyPolicy',
        success: false,
        detail: expect.objectContaining({ code: 'STALE_POLICY' }),
      }),
    )
  } finally {
    const change = { preset: 'private' } as const
    const { revision } = await call('previewPolicy', { ...location, change })
    await call('applyPolicy', { ...location, change, revision })
  }
})
