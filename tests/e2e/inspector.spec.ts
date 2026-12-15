import { test, expect, type Page } from '@playwright/test'
import { api, location, remove, seed, target, unique, rpc } from './helpers.js'

const inspector = (page: Page) => page.locator('#explorer .inspector')
const card = (page: Page, name: string) =>
  page.locator('#explorer .card').getByRole('button', { name, exact: true })
test('previews PDF on canvas plus native media and text, without embedded frames', async ({ page }) => {
  await page.goto('/')
  const pane = inspector(page)
  for (const [name, selector] of [
    ['Alpine sunrise.svg', 'img'],
    ['Brand guidelines.pdf', 'canvas'],
    ['Campaign notes.md', 'pre'],
    ['Studio tone.wav', 'audio'],
    ['Test footage.webm', 'video'],
  ]) {
    await card(page, name).click()
    const preview = pane.locator('.preview ' + selector)
    await expect(preview).toBeVisible()
    if (selector === 'img')
      await expect
        .poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
    if (selector === 'pre') await expect(preview).toContainText('Launch assets')
    if (selector === 'video' || selector === 'audio')
      await expect
        .poll(() => preview.evaluate((node) => (node as HTMLMediaElement).readyState))
        .toBeGreaterThan(0)
    await expect(page.locator('iframe')).toHaveCount(0)
    await pane.getByRole('button', { name: 'Close' }).click()
  }
})

test('edits metadata and tags, generates a custom attachment and revokes a link from the inspector', async ({
  page,
}) => {
  const name = unique() + '.txt'
  const pane = inspector(page)
  await seed(page, name)
  try {
    await page.goto('/')
    await card(page, name).click()
    await pane.getByRole('tab', { name: 'Metadata' }).click()
    for (const [action, key, value] of [
      ['Add field', 'project', 'launch'],
      ['Add tag', 'stage', 'final'],
    ]) {
      await pane.getByRole('button', { name: action }).click()
      await pane.getByLabel('Key', { exact: true }).last().fill(key)
      await pane.getByLabel('Value', { exact: true }).last().fill(value)
    }
    await pane.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Changes saved')).toBeVisible()
    expect(await api(page, 'stat', target(name))).toMatchObject({
      metadata: { project: 'launch' },
      tags: { stage: 'final' },
    })
    await pane.getByRole('tab', { name: 'Links' }).click()
    const signed = pane.locator('.panel-card').filter({ hasText: 'Temporary link' })
    await signed.getByRole('spinbutton').fill('77')
    await signed.getByText('Download instead of opening').click()
    await signed.getByRole('button', { name: 'Generate link' }).click()
    const url = new URL(await signed.getByLabel('Copy link').inputValue())
    expect(url.searchParams.get('X-Amz-Expires')).toBe('77')
    expect(url.searchParams.get('response-content-disposition')).toContain('attachment')
    await pane.getByLabel('Download limit').fill('2')
    await pane.getByRole('button', { name: 'Create share link' }).click()
    await expect(pane.getByText('Active', { exact: true })).toBeVisible()
    const [share] = await api(page, 'shares', { ...location, prefix: name })
    expect(share.maxDownloads).toBe(2)
    await pane.getByRole('button', { name: 'Revoke' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke' }).click()
    await expect(pane.getByText('Revoked', { exact: true })).toBeVisible()
    expect((await page.request.get(share.url)).status()).toBe(410)
  } finally {
    await remove(page, name)
  }
})

test('switches bucket, blocks unsafe JSON and applies a reviewed public prefix to a private test object', async ({
  page,
}) => {
  const vault = { ...location, bucket: 'private-vault' }
  const prefix = unique() + '/'
  const object = { ...vault, key: prefix + 'probe.txt' }
  const signed = await api(page, 'signPut', { ...object, contentType: 'text/plain', size: 3 })
  expect(
    (await page.request.put(signed.url, { data: 'yes', headers: signed.headers })).ok(),
  ).toBeTruthy()
  const url = 'http://127.0.0.1:19000/private-vault/' + object.key
  const before = await api(page, 'policy', vault)
  expect(before.policy).toBeNull()
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'private-vault', exact: true }).click()
    await expect(page.getByText('Confidential.txt', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Bucket policy' }).click()
    await page.getByRole('radio', { name: /Custom/ }).click()
    const unsafe = {
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: '*',
          Action: ['s3:PutObject'],
          Resource: ['arn:aws:s3:::private-vault/*'],
        },
      ],
    }
    await page.getByLabel('Policy document').fill(JSON.stringify(unsafe))
    await page.getByRole('button', { name: 'Review changes' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Apply policy' })).toHaveCount(0)
    await page.getByRole('radio', { name: /Public folder/ }).click()
    await page.getByLabel('Prefix', { exact: true }).fill(prefix)
    await page.getByRole('button', { name: 'Review changes' }).click()
    await expect(page.locator('.diff')).toContainText(prefix)
    expect((await page.request.get(url)).status()).toBe(403)
    await page.getByRole('button', { name: 'Apply policy' }).click()
    await expect(page.getByText('Bucket policy updated')).toBeVisible()
    expect(await (await page.request.get(url)).text()).toBe('yes')
    expect(
      (await page.request.get('http://127.0.0.1:19000/private-vault/Confidential.txt')).status(),
    ).toBe(403)
    expect((await rpc(page, 'policy', vault, 'viewer')).status()).toBe(403)
  } finally {
    const change = { preset: 'private' } as const
    const { revision } = await api(page, 'previewPolicy', { ...vault, change })
    await api(page, 'applyPolicy', { ...vault, change, revision })
    await api(page, 'remove', object)
  }
})

test('an administrator can list and abort a real abandoned multipart upload and inspect the audit entry', async ({
  page,
}) => {
  const file = target(unique() + '.bin')
  const upload = await api(page, 'startMultipart', {
    ...file,
    contentType: 'application/octet-stream',
    size: 8 * 1024 ** 2,
  })
  const pending = () => api(page, 'pending', { ...location, prefix: '' })
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Upload cleanup' }).click()
    await page.locator('#explorer select').selectOption('0')
    const row = page.getByRole('row').filter({ hasText: file.key })
    await row.hover()
    await row.getByRole('button', { name: 'Abort', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Abort', exact: true }).click()
    await expect(row).toHaveCount(0)
    expect(await pending()).not.toContainEqual(expect.objectContaining(upload))
    await page.getByRole('button', { name: 'Activity', exact: true }).click()
    await expect(page.getByRole('row').filter({ hasText: file.key }).first()).toContainText(
      'abortMultipart',
    )
  } finally {
    if ((await pending()).some((p) => p.uploadId === upload.uploadId))
      await api(page, 'abortMultipart', { ...file, ...upload })
  }
})

test('a dark details pane leaves room for a working selection toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 840 })
  await page.goto('/')
  await page.getByLabel('Theme', { exact: true }).selectOption('dark')
  await card(page, 'Campaign notes.md').click()
  await expect(inspector(page)).toBeVisible()
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Select Campaign notes.md' }).click()
  await expect(inspector(page)).toBeVisible()
  const toolbar = page.getByRole('toolbar')
  await expect(toolbar).toBeVisible()
  expect(await toolbar.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBeTruthy()
  await toolbar.getByRole('button', { name: 'Clear selection' }).click()
  await expect(inspector(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await page.getByRole('searchbox').fill('campaign')
  await expect(page.locator('#explorer tbody tr')).toHaveCount(1)
  await expect(page.locator('#explorer tbody tr')).toContainText('Campaign notes.md')
})

test('switching buckets drops old files and details before the new list arrives', async ({ page }) => {
  await page.goto('/')
  const file = card(page, 'Campaign notes.md')
  await file.click()
  await expect(inspector(page).locator('.preview pre')).toContainText('Launch assets')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/gonja/list', async (route) => {
    await gate
    await route.continue()
  })
  const loading = page.waitForRequest('**/api/gonja/list')
  await page.getByRole('button', { name: 'private-vault', exact: true }).click()
  await loading
  try {
    await expect(file).toHaveCount(0)
    await expect(inspector(page)).toHaveCount(0)
  } finally {
    release()
  }
  await expect(card(page, 'Confidential.txt')).toBeVisible()
  await expect(inspector(page)).toHaveCount(0)
})

test('search removes hidden files from the selection and details', async ({ page }) => {
  await page.goto('/')
  await card(page, 'Campaign notes.md').click()
  await page.getByRole('checkbox', { name: 'Select Campaign notes.md' }).click()
  await expect(page.getByRole('toolbar')).toBeVisible()
  await page.getByRole('searchbox').fill('Alpine')
  await expect(card(page, 'Campaign notes.md')).toHaveCount(0)
  await expect(card(page, 'Alpine sunrise.svg')).toBeVisible()
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(inspector(page)).toHaveCount(0)
  await page.getByRole('searchbox').clear()
  await expect(card(page, 'Campaign notes.md')).toBeVisible()
  await expect(page.getByRole('toolbar')).toHaveCount(0)
})
