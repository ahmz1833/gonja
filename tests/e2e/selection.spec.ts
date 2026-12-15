import { expect, test, type Locator } from '@playwright/test'
import { remove, unique } from './helpers.js'

async function expectSelection(box: Locator, state: 'false' | 'mixed' | 'true') {
  await expect(box).toHaveAttribute('aria-checked', state)
  const mark = box.locator('svg')
  if (state === 'false') {
    await expect(mark).toHaveCount(0)
  } else {
    await expect(mark).toBeVisible()
    await expect(mark).toHaveClass(state === 'mixed' ? /lucide-minus/ : /lucide-check/)
  }
}

for (const narrow of [false, true]) {
  test(`folder icons stay in place during hover, focus and selection in ${narrow ? 'narrow RTL' : 'wide LTR'} grids`, async ({
    page,
  }) => {
    await page.goto('/')
    const explorer = page.locator('#explorer')
    if (narrow) {
      await page.getByRole('button', { name: 'Mobile' }).click()
      await page.getByRole('button', { name: 'Switch language' }).click()
      await expect(explorer.locator('.shell')).toHaveAttribute('dir', 'rtl')
    }
    const folder = explorer.locator('.folder-tile').filter({ hasText: 'public' })
    const icon = folder.locator('.folder-icon svg')
    const name = folder.locator('.name')
    const check = folder.getByRole('checkbox')
    const open = folder.getByRole('button', { name: 'public', exact: true })
    await expect(icon).toBeVisible()
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.fonts.ready)
    const placement = () => Promise.all([icon.boundingBox(), name.boundingBox()])
    const before = await placement()
    await folder.hover()
    await expect(icon).toBeVisible()
    await expect(folder.locator('.tile-actions')).toHaveCSS('opacity', '1')
    expect(await placement()).toEqual(before)
    await check.click()
    await expectSelection(check, 'true')
    await page.mouse.move(0, 0)
    await expect(icon).toBeVisible()
    expect(await placement()).toEqual(before)
    await check.press('Space')
    await expectSelection(check, 'false')
    await open.focus()
    await expect(icon).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(check).toBeFocused()
    await expect(icon).toBeVisible()
    await open.click()
    await expect(explorer.getByText('Welcome.txt', { exact: true })).toBeVisible()
  })
}

test('the header checkbox stays empty until a row is selected in either language', async ({ page }) => {
  await page.goto('/')
  const explorer = page.locator('#explorer')
  await page.getByRole('button', { name: 'List', exact: true }).click()
  const header = explorer.locator('thead').getByRole('checkbox')
  const rows = explorer.locator('tbody').getByRole('checkbox')
  await expect(rows.first()).toBeVisible()
  await header.hover()
  await expectSelection(header, 'false')
  await page.locator('header [aria-keyshortcuts]').click()
  await expect(explorer.locator('.shell')).toHaveAttribute('dir', 'rtl')
  await expectSelection(header, 'false')
  await rows.first().click()
  await expectSelection(rows.first(), 'true')
  await expectSelection(header, 'mixed')
  await header.click()
  await expectSelection(header, 'true')
  await expect(rows.and(page.locator('[aria-checked=false]'))).toHaveCount(0)
  await header.click()
  await expectSelection(header, 'false')
  await expectSelection(rows.first(), 'false')
})

test('the multi-picker toggles eligible rows and keeps choices from other folders', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Client API' }).click()
  await page.locator('aside.panel').getByRole('button', { name: 'Open picker' }).click()
  const picker = page.getByRole('dialog')
  await picker.getByRole('button', { name: 'List', exact: true }).click()
  const header = picker.locator('thead').getByRole('checkbox')
  const choices = picker.locator('tbody').getByRole('checkbox')
  await choices.first().click()
  await expectSelection(header, 'mixed')
  await picker.getByRole('button', { name: 'public', exact: true }).click()
  await expect(picker.getByText('Welcome.txt', { exact: true })).toBeVisible()
  await expectSelection(header, 'false')
  await header.click()
  await expectSelection(header, 'true')
  await header.click()
  await expectSelection(header, 'false')
  await picker.getByRole('button', { name: 'public-assets', exact: true }).last().click()
  await expectSelection(header, 'mixed')
  await expectSelection(choices.first(), 'true')
})

test('multi-picker keeps all uploads when the confirmations arrive together', async ({ page }) => {
  const keys = [unique() + '.txt', unique() + '.txt', unique() + '.txt']
  await page.addInitScript((count) => {
    const original = window.fetch
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    window.fetch = async (...args) => {
      const response = await original(...args)
      if (response.url.endsWith('/api/gonja/confirmUpload')) {
        const body = await response.json()
        response.json = async () => body
        if (--count === 0) release()
        await gate
      }
      return response
    }
  }, keys.length)
  await page.goto('/')
  await page.getByRole('button', { name: 'Client API' }).click()
  await page.locator('aside.panel').getByRole('button', { name: 'Open picker' }).click()
  const picker = page.getByRole('dialog')
  await expect(picker.getByText('Campaign notes.md', { exact: true })).toBeVisible()
  try {
    await picker
      .locator('input[type=file]')
      .setInputFiles(keys.map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) })))
    for (const name of keys)
      await expect(picker.locator('.card').filter({ hasText: name })).toBeVisible()
    await picker.getByRole('button', { name: 'Select 3 files' }).click()
    for (const name of keys) await expect(page.getByTestId('client-result')).toContainText(name)
  } finally {
    await remove(page, ...keys)
  }
})
