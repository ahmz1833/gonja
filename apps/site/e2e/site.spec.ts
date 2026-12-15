import { expect, test, type Page } from '@playwright/test'
import ui from '@gonja/ui/package.json' with { type: 'json' }
import { docPath, SLUGS } from '../build/docs.ts'

const BASE = process.env.SITE_TEST_BASE ?? '/gonja/'

function attachCollectors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('response', (res) => {
    const url = res.url()
    if (url.startsWith('http://127.0.0.1:4320') && res.status() >= 400) {
      errors.push(`http ${res.status()}: ${url}`)
    }
  })
  return errors
}

test.describe('Gonja site smoke suite', () => {
  test('landing page loads under non-root base, mounts hero explorer, switches tabs and theme', async ({
    page,
  }) => {
    const errors = attachCollectors(page)
    const response = await page.goto('./')
    expect(response?.status()).toBe(200)
    expect(new URL(page.url()).pathname).toBe(BASE)

    const tag = 'v' + ui.version
    await expect(page.locator('.version-pill')).toHaveText(tag)
    const notes = page.locator('.hero .eyebrow')
    await expect(notes).toHaveText(tag + ' release notes')
    await expect(notes).toHaveAttribute('href', 'https://github.com/ahmz1833/gonja/releases/tag/' + tag)
    await expect(page.locator('#hero-title')).toContainText('Every bucket')

    // All internal header/footer links stay prefixed under BASE
    const hrefs = await page
      .locator('.site-header a[href], .site-footer a[href]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''))
    for (const href of hrefs) {
      if (href.startsWith('http') || href.startsWith('#')) continue
      expect(href, `Link "${href}" must stay under ${BASE}`).toMatch(new RegExp(`^${BASE}`))
    }

    // Hero explorer mounts inside its Shadow DOM and renders seeded fixtures
    const hero = page.locator('#hero-explorer')
    await hero.scrollIntoViewIfNeeded()
    await expect(hero).toHaveAttribute('data-state', 'ready')
    await expect(hero.locator('.shell')).toBeVisible()
    await expect(hero.locator('.shell')).toContainText('Atrium.svg')

    // Quick-start tabs switch and hidden panels are genuinely hidden
    const serverPanel = page.locator('#panel-server')
    const browserPanel = page.locator('#panel-browser')
    const reactPanel = page.locator('#panel-react')
    const dockerPanel = page.locator('#panel-docker')

    await expect(serverPanel).toBeVisible()
    await expect(browserPanel).toBeHidden()
    await expect(reactPanel).toBeHidden()
    await expect(dockerPanel).toBeHidden()

    await page.locator('#tab-browser').click()
    await expect(browserPanel).toBeVisible()
    await expect(serverPanel).toBeHidden()

    await page.locator('#tab-react').click()
    await expect(reactPanel).toBeVisible()
    await expect(reactPanel).toContainText('GonjaPickerModal')

    await page.locator('#tab-docker').click()
    await expect(dockerPanel).toBeVisible()
    await expect(dockerPanel).toContainText('GONJA_ORIGIN')

    // Theme toggle flips html[data-theme]
    const initialTheme = await page.locator('html').getAttribute('data-theme')
    await page.locator('[data-action="theme"]').click()
    const toggledTheme = await page.locator('html').getAttribute('data-theme')
    expect(toggledTheme).not.toBe(initialTheme)

    // Zero horizontal overflow
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)

    expect(errors).toEqual([])
  })

  test('nav links resolve cleanly under non-root base path', async ({ page, isMobile }) => {
    const errors = attachCollectors(page)
    await page.goto('./')

    if (isMobile) await page.locator('.menu-toggle').click()
    await page.locator('.site-nav a', { hasText: 'Docs' }).click()
    await expect(page).toHaveURL(new RegExp(`${BASE}docs/$`))
    await expect(page.locator('.prose h1')).toContainText('Overview')

    if (isMobile) await page.locator('.menu-toggle').click()
    await page.locator('.site-nav a', { hasText: 'Live demo' }).click()
    await expect(page).toHaveURL(new RegExp(`${BASE}demo/$`))
    await expect(page.locator('h1')).toContainText('The real explorer')

    expect(errors).toEqual([])
  })

  test('live demo mounts explorer, flips RTL in Persian, toggles theme/width, opens picker and uploads', async ({
    page,
  }) => {
    const errors = attachCollectors(page)
    const response = await page.goto('./demo/')
    expect(response?.status()).toBe(200)

    await expect(page.locator('.demo-badge')).toContainText('In-browser demo')

    const explorer = page.locator('#demo-explorer')
    await expect(explorer).toHaveAttribute('data-state', 'ready')
    const shell = explorer.locator('.shell')
    await expect(shell).toHaveAttribute('dir', 'ltr')
    await expect(shell).toHaveAttribute('lang', 'en')
    await expect(shell).toContainText('Atrium.svg')
    await expect(shell).toContainText('Design')

    // Switch to Persian and verify Shadow DOM dir flips to rtl
    await page.locator('[data-locale="fa"]').click()
    await expect(explorer).toHaveAttribute('data-state', 'ready')
    await expect(explorer.locator('.shell')).toHaveAttribute('dir', 'rtl')
    await expect(explorer.locator('.shell')).toHaveAttribute('lang', 'fa')

    // Switch back to English
    await page.locator('[data-locale="en"]').click()
    await expect(explorer.locator('.shell')).toHaveAttribute('dir', 'ltr')

    // Toggle dark explorer theme and narrow 380px container
    await page.locator('[data-demo-theme="dark"]').click()
    await expect(page.locator('#demo-stage')).toHaveAttribute('data-theme', 'dark')
    await page.locator('[data-width="narrow"]').click()
    await expect(page.locator('#demo-stage')).toHaveAttribute('data-width', 'narrow')
    await page.waitForTimeout(300)
    const frameWidth = await page
      .locator('.demo-frame')
      .evaluate((el) => el.getBoundingClientRect().width)
    expect(frameWidth).toBeLessThanOrEqual(382)

    await page.locator('[data-width="wide"]').click()
    await page.locator('[data-demo-theme="light"]').click()

    // Open modal picker, select a file, confirm, and inspect client output
    await page.locator('#open-picker').click()
    const picker = page.locator('[data-gonja="picker"]')
    await expect(picker.locator('dialog.picker-overlay')).toBeVisible()
    await picker.getByRole('button', { name: 'Atrium.svg' }).click()
    await picker.locator('.picker-foot button.btn.primary').click()
    await expect(picker).toHaveCount(0)

    const output = page.locator('#output')
    await expect(output).toContainText('openPicker() → 1 asset')
    await expect(output).toContainText('"key": "Atrium.svg"')
    await expect(output).toContainText('"mimeType": "image/svg+xml"')
    await expect(output).toContainText('"sizeBytes"')

    // Upload via client.upload()
    await page.locator('#client-upload').setInputFiles({
      name: 'smoke-note.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello from smoke test'),
    })
    await expect(output).toContainText('upload() → asset')
    await expect(output).toContainText('smoke-note.txt')

    // Zero horizontal overflow
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)

    expect(errors).toEqual([])
  })

  test('all 20 docs pages render cleanly with zero console or HTTP errors', async ({ page }) => {
    const errors = attachCollectors(page)
    expect(SLUGS).toHaveLength(20)

    for (const slug of SLUGS) {
      const target = './' + docPath(slug)
      const response = await page.goto(target)
      expect(response?.status(), `HTTP status for ${slug}`).toBe(200)
      await expect(page.locator('.prose h1'), `h1 on ${slug}`).toBeVisible()
      const textLen = await page.locator('.prose').evaluate((el) => el.textContent?.trim().length ?? 0)
      expect(textLen, `Content length on ${slug}`).toBeGreaterThan(200)

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth, `Horizontal overflow on ${slug}`).toBeLessThanOrEqual(
        overflow.clientWidth,
      )
    }

    expect(errors).toEqual([])
  })
})
