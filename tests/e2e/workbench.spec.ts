import { test, expect } from '@playwright/test'
import { api, rpc, location, target, unique, remove } from './helpers.js'

test('host role changes drive controls and server-side source and destination checks', async ({
  page,
}) => {
  await page.goto('/')
  const host = page.locator('#explorer')
  await expect(host.getByRole('button', { name: 'Upload', exact: true })).toBeVisible()
  await page.getByLabel('Role', { exact: true }).selectOption('viewer')
  await expect(host.getByText('Campaign notes.md', { exact: true }).first()).toBeVisible()
  await expect(host.getByRole('button', { name: 'Upload', exact: true })).toHaveCount(0)
  expect((await rpc(page, 'remove', target('public/test.txt'), 'viewer')).status()).toBe(403)
  await page.getByLabel('Role', { exact: true }).selectOption('editor')
  await expect(host.getByText('Welcome.txt', { exact: true }).first()).toBeVisible()
  await expect(host.getByText('Campaign notes.md', { exact: true })).toHaveCount(0)
  await expect(host.getByRole('button', { name: 'Bucket policy' })).toHaveCount(0)
  expect((await rpc(page, 'list', { ...location, prefix: '' }, 'editor')).status()).toBe(403)
  expect(
    (
      await rpc(
        page,
        'move',
        { ...target('public/missing.txt'), destination: 'private/escape.txt' },
        'editor',
      )
    ).status(),
  ).toBe(403)
  expect(
    (
      await rpc(
        page,
        'move',
        { ...target('private/escape.txt'), destination: 'public/missing.txt' },
        'editor',
      )
    ).status(),
  ).toBe(403)
  expect((await rpc(page, 'preview', target('public/../private/escape.txt'), 'editor')).ok()).toBe(false)
  expect((await rpc(page, 'session', {}, 'unknown')).status()).toBe(401)
})

test('wide and 380px containers switch themes and directions while object names remain isolated', async ({
  page,
}) => {
  await page.goto('/')
  const root = page.getByTestId('container')
  const filename = root.getByText('Campaign notes.md', { exact: true }).first()
  await expect(filename).toBeVisible()
  await expect.poll(async () => (await root.boundingBox())!.width).toBeGreaterThan(1200)
  await page.getByLabel('Theme', { exact: true }).selectOption('dark')
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Mobile' }).click()
  await expect.poll(async () => (await root.boundingBox())!.width).toBe(380)
  await page.getByRole('button', { name: 'Switch language' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(root.locator('[dir=rtl]').first()).toBeVisible()
  await expect(filename).toBeVisible()
  expect(await filename.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr')
  expect(await root.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await page.locator('header .plain').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.getByRole('button', { name: 'Full width' }).click()
  await expect.poll(async () => (await root.boundingBox())!.width).toBeGreaterThan(1200)
})

test('imperative upload, progress, resolved preview and multipart cancellation release storage', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Client API' }).click()
  const panel = page.locator('aside.panel')
  const input = panel.locator('input[type=file]')
  const name = unique() + '.txt'
  const canceled = unique() + '.bin'
  try {
    await input.setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('direct') })
    await expect(page.getByTestId('client-result')).toContainText(name)
    await expect(panel.locator('progress')).toHaveAttribute('value', '100')
    await panel.getByRole('button', { name: 'Resolve URL' }).click()
    await expect(page.getByTestId('client-result')).toContainText('X-Amz-Signature')
    const url = JSON.parse(await page.getByTestId('client-result').innerText())
    expect(await (await page.request.get(url)).text()).toBe('direct')
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    await page.route('**/api/gonja/signPart', async (route) => {
      await gate
      await route.continue().catch(() => {})
    })
    const pending = page.waitForRequest('**/api/gonja/signPart')
    const aborted = page.waitForResponse('**/api/gonja/abortMultipart')
    await input.setInputFiles({
      name: canceled,
      mimeType: 'application/octet-stream',
      buffer: Buffer.alloc(7 * 1024 ** 2, 7),
    })
    await pending
    await panel.getByRole('button', { name: 'Cancel' }).click()
    release()
    expect((await aborted).status()).toBe(200)
    expect(await api(page, 'pending', { ...location, prefix: '' })).not.toContainEqual(
      expect.objectContaining({ key: canceled }),
    )
  } finally {
    await remove(page, name, canceled)
  }
})

test('activity can load older pages while other actions are being recorded', async ({ page }) => {
  const batch = unique()
  await api(page, 'publicUrl', target(batch + '-oldest'))
  for (let i = 0; i < 6; i++) {
    await Promise.all(
      Array.from({ length: 9 }, (_, n) => api(page, 'publicUrl', target(batch + '-' + (i * 9 + n)))),
    )
  }
  await page.goto('/')
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  const rows = page.locator('#explorer tbody tr')
  await expect(rows).toHaveCount(50)
  await expect(rows.filter({ hasText: batch + '-oldest' })).toHaveCount(0)
  await api(page, 'publicUrl', target(batch + '-newest'))
  await page.getByRole('button', { name: 'Load more' }).click()
  await expect(rows.filter({ hasText: batch + '-oldest' })).toHaveCount(1)
  await expect(rows.filter({ hasText: batch })).toHaveCount(55)
  await expect(rows.filter({ hasText: batch + '-newest' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(rows.filter({ hasText: batch + '-newest' })).toHaveCount(1)
})
