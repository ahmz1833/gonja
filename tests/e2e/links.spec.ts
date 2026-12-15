import { test, expect } from '@playwright/test'
import { api, location, remove, seed, target, unique } from './helpers.js'

test('the browser follows permanent and signed links and atomic share redirects, including revocation', async ({
  page,
}) => {
  const key = 'public/' + unique() + '.txt'
  const file = target(key)
  await seed(page, key, 'shared from the browser')
  try {
    await page.goto('/')
    const baseline = await api(page, 'publicUrl', file)
    expect(await page.evaluate(async (url) => (await fetch(url)).text(), baseline.url)).toBe(
      'shared from the browser',
    )
    const signed = await api(page, 'signGet', {
      ...file,
      ttlSeconds: 75,
      filename: 'export.txt',
      forceDownload: true,
    })
    expect(new URL(signed.url).searchParams.get('X-Amz-Expires')).toBe('75')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate((url) => {
        window.location.assign(url)
      }, signed.url),
    ])
    expect(download.suggestedFilename()).toBe('export.txt')
    expect(await download.failure()).toBeNull()
    const grant = await api(page, 'createShare', { ...file, ttlSeconds: 60, maxDownloads: 2 })
    const results = await page.evaluate(
      async (url) =>
        Promise.all(
          Array.from({ length: 8 }, async () => {
            const r = await fetch(url, { cache: 'no-store' })
            return { status: r.status, redirected: r.redirected, body: await r.text() }
          }),
        ),
      grant.url,
    )
    expect(results.filter((r) => r.redirected && r.body === 'shared from the browser')).toHaveLength(2)
    expect(results.filter((r) => r.status === 410)).toHaveLength(6)
    const revocable = await api(page, 'createShare', { ...file, ttlSeconds: 600 })
    const response = await page.request.get(revocable.url, { maxRedirects: 0 })
    expect(response.status()).toBe(302)
    expect(
      Number(new URL(response.headers().location).searchParams.get('X-Amz-Expires')),
    ).toBeLessThanOrEqual(60)
    await api(page, 'revokeShare', { token: revocable.token })
    expect((await page.goto(revocable.url))?.status()).toBe(410)
    const events = await api(page, 'audit', { ...location, prefix: 'public/' })
    expect(events.filter((e) => e.key === key && e.success).map((e) => e.action)).toEqual(
      expect.arrayContaining(['confirmUpload', 'signGet', 'createShare', 'accessShare', 'revokeShare']),
    )
  } finally {
    await remove(page, key)
  }
})
