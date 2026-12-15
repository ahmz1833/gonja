import { test, expect, type Page } from '@playwright/test'
import { api, location, remove, seed, target, unique } from './helpers.js'

const item = (page: Page, name: string) =>
  page
    .locator('#explorer .card, #explorer .folder-tile, #explorer .table tbody tr')
    .filter({ hasText: name })
async function action(page: Page, name: string, command: string) {
  const entry = item(page, name)
  await entry.hover()
  await entry.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: command, exact: true }).click()
}
async function move(page: Page, name: string, destination: string) {
  await action(page, name, 'Move')
  const dialog = page.getByRole('dialog')
  await dialog.getByText(destination, { exact: true }).click()
  await dialog.getByRole('button', { name: 'Move here' }).click()
}

test('direct upload, multipart progress and confirmed delete go through the explorer', async ({
  page,
}) => {
  const text = unique() + '.txt',
    binary = unique() + '.bin'
  const host = page.locator('#explorer')
  const puts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts.push(r.url())
  })
  await page.goto('/')
  let release!: () => void
  const gate = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/api/gonja/finishMultipart', async (route) => {
    await gate
    await route.continue().catch(() => {})
  })
  try {
    const chooser = page.waitForEvent('filechooser')
    await host.getByRole('button', { name: 'Upload', exact: true }).click()
    const ready = page.waitForRequest('**/api/gonja/finishMultipart')
    await (
      await chooser
    ).setFiles([
      { name: text, mimeType: 'text/plain', buffer: Buffer.from('Gonja') },
      { name: binary, mimeType: 'application/octet-stream', buffer: Buffer.alloc(7 * 1024 ** 2, 23) },
    ])
    await ready
    await expect(host.getByRole('progressbar', { name: binary })).toBeVisible()
    release()
    await expect(host.getByText('Uploads complete')).toBeVisible()
    await expect(item(page, text)).toBeVisible()
    await expect(item(page, binary)).toBeVisible()
    expect(puts.filter((url) => url.includes('partNumber='))).toHaveLength(2)
    expect(puts.every((url) => new URL(url).port === '19000')).toBeTruthy()
    expect((await api(page, 'stat', target(binary))).size).toBe(7 * 1024 ** 2)
    await host.locator('.tray').getByRole('button', { name: 'Close' }).click()
    await action(page, text, 'Delete')
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(item(page, text)).toHaveCount(0)
  } finally {
    release()
    await remove(page, text, binary)
  }
})

test('new folder, rename, single move and batch move preserve colliding nested sources', async ({
  page,
}) => {
  const name = unique(),
    file = unique() + '.txt',
    newFile = unique() + '.txt'
  const folder = name + '/',
    destination = 'public/' + folder
  const blocked = 'nested/taken.txt'
  await seed(page, file)
  await seed(page, destination + blocked, 'original')
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  try {
    await page.getByRole('button', { name: 'New folder', exact: true }).click()
    await dialog.getByLabel('Folder name').fill(name)
    await dialog.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(item(page, name)).toBeVisible()
    await action(page, file, 'Rename')
    await dialog.getByLabel('New name').fill(newFile)
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(item(page, newFile)).toBeVisible()
    await move(page, newFile, name)
    await expect(item(page, newFile)).toHaveCount(0)
    await seed(page, folder + blocked, 'retained')
    await move(page, name, 'public')
    await expect(dialog.getByText('Failed items', { exact: false })).toBeVisible()
    await expect(dialog.getByText(folder + blocked, { exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: 'Done' }).click()
    expect((await api(page, 'stat', target(destination + newFile))).size).toBe(6)
    for (const [prefix, expected] of [
      [folder, 'retained'],
      [destination, 'original'],
    ] as const) {
      const { url } = await api(page, 'preview', target(prefix + blocked))
      expect(await (await page.request.get(url)).text()).toBe(expected)
    }
    const events = await api(page, 'audit', { ...location, prefix: folder })
    expect(events).toContainEqual(expect.objectContaining({ action: 'moveFolder', success: false }))
  } finally {
    await remove(
      page,
      file,
      newFile,
      ...[folder, destination].flatMap((p) => [p + newFile, p + blocked, p]),
    )
  }
})

test('picker returns normalized selections, filters by MIME and resolves cancellation to null', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Client API' }).click()
  const panel = page.locator('aside.panel')
  await panel.getByLabel('File types').selectOption('image/*')
  await panel.getByRole('button', { name: 'Open picker' }).click()
  const picker = page.getByRole('dialog')
  await expect(picker).toBeVisible()
  await expect(picker.getByText('Campaign notes.md', { exact: true })).toHaveCount(0)
  for (const key of ['Alpine sunrise.svg', 'Blue hour.svg']) {
    const card = picker.locator('.card').filter({ hasText: key })
    await card.hover()
    await card.getByRole('checkbox').click()
  }
  await picker.getByRole('button', { name: 'Select 2 files' }).click()
  const result = page.getByTestId('client-result')
  await expect(result).toContainText('Alpine sunrise.svg')
  expect(JSON.parse(await result.innerText())).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ...location, key: 'Alpine sunrise.svg' }),
      expect.objectContaining({ ...location, key: 'Blue hour.svg' }),
    ]),
  )
  await panel.getByRole('button', { name: 'Open picker' }).click()
  await expect(picker).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(result).toHaveText('null')
})

test('infinite scroll waits for a manual retry after a failed page', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/gonja/list', (route) => {
    if (!route.request().postDataJSON().cursor) {
      return route.fulfill({ json: { folders: ['First/'], files: [], cursor: 'next-page' } })
    }
    if (++attempts === 1) {
      return route.fulfill({ status: 503, json: { error: { code: 'BUSY', message: 'Storage busy' } } })
    }
    return route.fulfill({ json: { folders: ['Second/'], files: [] } })
  })
  await page.goto('/')
  await expect(page.getByText('Storage busy', { exact: true })).toBeVisible()
  const retry = page.locator('#explorer .load-more').getByRole('button', { name: 'Retry' })
  await expect(retry).toBeEnabled()
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(item(page, 'First')).toBeVisible()
  expect(attempts).toBe(1)
  await retry.click()
  await expect(item(page, 'Second')).toBeVisible()
  expect(attempts).toBe(2)
})
