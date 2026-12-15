import { test, expect, type Locator, type Page } from '@playwright/test'
import { remove, seed, unique } from './helpers.js'

const persianDigit = /[۰-۹]/
const toggleLocale = (page: Page) => page.locator('header [aria-keyshortcuts]').click()

async function expectShell(shell: Locator, locale: 'en' | 'fa') {
  await expect(shell).toHaveAttribute('lang', locale)
  await expect(shell).toHaveAttribute('dir', locale === 'fa' ? 'rtl' : 'ltr')
}

async function sameNode(locator: Locator, original: Awaited<ReturnType<Locator['elementHandle']>>) {
  expect(await locator.evaluate((node, before) => node === before && node.isConnected, original)).toBe(
    true,
  )
}

async function seedFolder(page: Page) {
  const folder = unique()
  const keys = [`${folder}/alpha.txt`, `${folder}/beta.txt`]
  for (const key of keys) await seed(page, key, 'locale test')
  return { folder, keys }
}

for (const width of [0, 380]) {
  test(`explorer switches language in place in a ${width ? '380px' : 'wide'} container`, async ({
    page,
  }, info) => {
    const { folder, keys } = await seedFolder(page)
    try {
      await page.goto('/')
      if (width) {
        await page.getByRole('button', { name: 'Mobile' }).click()
        await expect
          .poll(async () => (await page.getByTestId('container').boundingBox())!.width)
          .toBe(380)
      }
      const host = page.locator('#explorer [data-gonja=explorer]')
      const shell = page.locator('#explorer .shell')
      await expectShell(shell, 'en')
      await page.locator('#explorer .folder-tile').getByRole('button', { name: folder }).click()
      const alpha = page.locator('#explorer .card').filter({ hasText: 'alpha.txt' })
      const beta = page.locator('#explorer .card').filter({ hasText: 'beta.txt' })
      await alpha.getByRole('button', { name: 'alpha.txt', exact: true }).click()
      const inspector = page.locator('#explorer .inspector')
      await expect(inspector).toHaveAttribute('aria-label', 'Details')
      // The inspector covers the grid in narrow containers, so select from the keyboard.
      await beta.getByRole('checkbox', { name: 'Select beta.txt' }).press('Enter')
      await expect(beta).toHaveClass(/selected/)
      const crumb = page.locator('#explorer .crumbs .crumb.current')
      await expect(crumb).toHaveText(folder)
      const original = await host.elementHandle()

      await toggleLocale(page)
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
      await expectShell(shell, 'fa')
      await expect(inspector).toHaveAttribute('aria-label', 'جزئیات')
      await expect(inspector).toContainText('alpha.txt')
      await expect(beta).toHaveClass(/selected/)
      await expect(crumb).toHaveText(folder)
      await expect(alpha.locator('.card-meta')).toContainText(persianDigit)
      expect(await shell.evaluate((node) => getComputedStyle(node).direction)).toBe('rtl')
      expect(
        await page.getByTestId('container').evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)
      await sameNode(host, original)
      await page.screenshot({ path: info.outputPath(`explorer-fa-${width || 'wide'}.png`) })

      await toggleLocale(page)
      await expectShell(shell, 'en')
      await expect(inspector).toHaveAttribute('aria-label', 'Details')
      await expect(beta).toHaveClass(/selected/)
      await expect(crumb).toHaveText(folder)
      await expect(alpha.locator('.card-meta')).not.toContainText(persianDigit)
      await sameNode(host, original)
      await page.screenshot({ path: info.outputPath(`explorer-en-${width || 'wide'}.png`) })
    } finally {
      await remove(page, ...keys)
    }
  })
}

test('the explorer scroll position survives a language switch', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Mobile' }).click()
  const content = page.locator('#explorer .content')
  await expect(page.locator('#explorer .card').first()).toBeVisible()
  await expect
    .poll(() => content.evaluate((node) => node.scrollHeight - node.clientHeight))
    .toBeGreaterThan(200)
  await content.evaluate((node) => node.scrollTo({ top: 200 }))
  const original = await content.elementHandle()
  await toggleLocale(page)
  await expectShell(page.locator('#explorer .shell'), 'fa')
  // Cross-script font metrics shift headings above the fold slightly under scroll anchoring.
  expect(Math.abs((await content.evaluate((node) => node.scrollTop)) - 200)).toBeLessThanOrEqual(8)
  await sameNode(content, original)
  await toggleLocale(page)
  await expectShell(page.locator('#explorer .shell'), 'en')
  expect(Math.abs((await content.evaluate((node) => node.scrollTop)) - 200)).toBeLessThanOrEqual(8)
  await sameNode(content, original)
})

test('an explicit explorer locale pins it until the host unpins it', async ({ page }) => {
  await page.goto('/')
  const host = page.locator('#explorer [data-gonja=explorer]')
  const shell = page.locator('#explorer .shell')
  await expect(page.locator('#explorer .card').first()).toBeVisible()
  const original = await host.elementHandle()
  await page.getByRole('button', { name: 'Client API' }).click()
  const pin = page.locator('aside.panel select').last()
  await pin.selectOption('en')
  await toggleLocale(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
  await expectShell(shell, 'en')
  await pin.selectOption('')
  await expectShell(shell, 'fa')
  await pin.selectOption('en')
  await expectShell(shell, 'en')
  await pin.selectOption('')
  await toggleLocale(page)
  await expectShell(shell, 'en')
  await sameNode(host, original)
})

for (const width of [1440, 380]) {
  test(`an open picker follows client.setLocale at ${width}px`, async ({ page }, info) => {
    const { folder, keys } = await seedFolder(page)
    try {
      await page.setViewportSize({ width, height: 860 })
      await page.goto('/')
      await page.getByRole('button', { name: 'Client API' }).click()
      await page.locator('aside.panel').getByRole('button', { name: 'Open picker' }).click()
      const picker = page.getByRole('dialog')
      const host = page.locator('[data-gonja=picker]')
      const shell = host.locator('.shell')
      await expect(picker).toBeVisible()
      await expectShell(shell, 'en')
      await expect(picker.locator('#gonja-picker-title')).toHaveText('Choose files')
      await picker.locator('.folder-tile').getByRole('button', { name: folder }).click()
      const alpha = picker.locator('.card').filter({ hasText: 'alpha.txt' })
      await alpha.hover()
      await alpha.getByRole('checkbox').click()
      await expect(alpha).toHaveClass(/selected/)
      const crumb = picker.locator('.crumbs .crumb.current')
      await expect(crumb).toHaveText(folder)
      const original = await host.elementHandle()

      // The modal makes the header inert, so the workbench shortcut drives client.setLocale.
      await page.keyboard.press('Alt+Shift+KeyL')
      await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
      await expectShell(shell, 'fa')
      await expect(picker.locator('#gonja-picker-title')).toHaveText('انتخاب فایل‌ها')
      await expect(alpha).toHaveClass(/selected/)
      await expect(crumb).toHaveText(folder)
      await expect(picker.locator('.picker-foot .chip')).toContainText(persianDigit)
      await sameNode(host, original)
      await page.screenshot({ path: info.outputPath(`picker-fa-${width}.png`) })

      await page.keyboard.press('Alt+Shift+KeyL')
      await expectShell(shell, 'en')
      await expect(picker.locator('#gonja-picker-title')).toHaveText('Choose files')
      await expect(alpha).toHaveClass(/selected/)
      await sameNode(host, original)
      await page.screenshot({ path: info.outputPath(`picker-en-${width}.png`) })

      await picker.getByRole('button', { name: 'Select file', exact: true }).click()
      const result = page.getByTestId('client-result')
      await expect(result).toContainText('alpha.txt')
      expect(JSON.parse(await result.innerText())).toEqual([
        expect.objectContaining({
          key: keys[0],
          size: Buffer.byteLength('locale test'),
          contentType: 'text/plain',
          mimeType: 'text/plain',
        }),
      ])
    } finally {
      await remove(page, ...keys)
    }
  })
}

test('host radius tokens of 2-4px square every Gonja surface', async ({ page }, info) => {
  await page.goto('/')
  await page.evaluate(() => {
    const style = document.body.style
    style.setProperty('--gonja-radius', '2px')
    style.setProperty('--gonja-radius-sm', '2px')
    style.setProperty('--gonja-radius-lg', '4px')
  })
  const radii = (root: Locator) =>
    root.evaluate((host) => {
      const offenders: string[] = []
      const named: Record<string, number> = {}
      for (const node of host.shadowRoot!.querySelectorAll<HTMLElement>('*')) {
        const style = getComputedStyle(node)
        if (style.display === 'none') continue
        const corners = [
          style.borderTopLeftRadius,
          style.borderTopRightRadius,
          style.borderBottomLeftRadius,
          style.borderBottomRightRadius,
        ]
        // Deliberate circles and pills use 50% or 999px.
        const px = corners
          .filter((value) => !value.includes('%'))
          .map((value) => parseFloat(value))
          .filter((value) => value < 999)
        const max = Math.max(0, ...px)
        for (const name of ['btn', 'icon-btn', 'card', 'folder-tile', 'row', 'menu', 'picker-dialog'])
          if (node.classList.contains(name)) named[name] = Math.max(named[name] ?? 0, max)
        if (max > 4) offenders.push(`${node.tagName.toLowerCase()}.${node.className}: ${max}px`)
      }
      return { offenders, named }
    })

  const explorer = page.locator('#explorer [data-gonja=explorer]')
  await expect(page.locator('#explorer .card').first()).toBeVisible()
  const card = page.locator('#explorer .card').first()
  await card.hover()
  await card.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.screenshot({ path: info.outputPath('square-radii.png') })
  let found = await radii(explorer)
  expect(found.offenders).toEqual([])
  for (const name of ['btn', 'icon-btn', 'card', 'folder-tile', 'menu'])
    expect(found.named[name], name).toBeLessThanOrEqual(4)
  await page.keyboard.press('Escape')

  await page.locator('#explorer').getByRole('button', { name: 'List' }).click()
  await expect(page.locator('#explorer .table tbody tr').first()).toBeVisible()
  found = await radii(explorer)
  expect(found.offenders).toEqual([])
  await page.locator('#explorer').getByRole('button', { name: 'Grid' }).click()

  await page.getByRole('button', { name: 'Client API' }).click()
  await page.locator('aside.panel').getByRole('button', { name: 'Open picker' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('[data-gonja=picker] .card').first()).toBeVisible()
  found = await radii(page.locator('[data-gonja=picker]'))
  expect(found.offenders).toEqual([])
  expect(found.named['picker-dialog']).toBeLessThanOrEqual(4)
  expect(found.named['btn']).toBeLessThanOrEqual(4)
  await page.keyboard.press('Escape')
})
