// Regenerates the README screenshots and GIFs from the real apps.
// Requires `pnpm build`, the QA stack (`pnpm infra:up`), Chromium and ffmpeg.
import { chromium } from '@playwright/test'
import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const out = resolve(process.argv[2] ?? 'docs/media')
const workbench = 'http://127.0.0.1:4310'
const standalone = 'http://127.0.0.1:4311'
const password = 'gonja-media-capture'
const prefix = 'Photography/'
const viewport = { width: 1280, height: 800 }
const s3 = new S3Client({
  region: 'us-east-1',
  endpoint: 'http://127.0.0.1:19000',
  forcePathStyle: true,
  credentials: { accessKeyId: 'gonja-local', secretAccessKey: 'gonja-local-secret' },
})

mkdirSync(out, { recursive: true })
const scratch = mkdtempSync(join(tmpdir(), 'gonja-media-'))

function serve(file, env) {
  const child = spawn(process.execPath, [file], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  return child
}

async function healthy(origin) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin + '/healthz')).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('Server did not start: ' + origin)
}

const servers = [
  serve('apps/workbench/dist/server.js', {}),
  serve('apps/standalone/dist/server.js', {
    PORT: '4311',
    HOST: '127.0.0.1',
    GONJA_ORIGIN: standalone,
    GONJA_ADMIN_USER: 'admin',
    GONJA_ADMIN_PASSWORD: password,
    GONJA_LOCAL: '1',
    SQLITE_PATH: ':memory:',
  }),
]

// Media must not leave capture uploads behind in the shared QA buckets.
const created = new Set()
async function cleanup() {
  for (const key of created)
    await s3.send(new DeleteObjectCommand({ Bucket: 'public-assets', Key: key })).catch(() => {})
}

function gif(video, name, { start = 0, end, width = 960, fps = 12 } = {}) {
  const trim = ['-ss', String(start / 1000), ...(end ? ['-to', String(end / 1000)] : [])]
  const filter = `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    ...trim,
    '-i',
    video,
    '-vf',
    filter,
    join(out, name),
  ])
}

const browser = await chromium.launch()

async function signedIn(options = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, ...options })
  const page = await context.newPage()
  await page.goto(standalone)
  await page.locator('[name=username]').fill('admin')
  await page.locator('[name=password]').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await card(page, 'Alpine sunrise.svg').waitFor()
  return { context, page }
}

async function recorder(name, setup) {
  const dir = join(scratch, name)
  const state = join(scratch, 'state.json')
  const context = await browser.newContext({
    viewport,
    storageState: state,
    recordVideo: { dir, size: viewport },
  })
  const page = await context.newPage()
  const began = Date.now()
  await setup?.(page)
  const mark = () => Date.now() - began
  return {
    page,
    mark,
    async finish(file, range) {
      await context.close()
      const [video] = readdirSync(dir)
      gif(join(dir, video), file, range)
    },
  }
}

const pause = (page, ms = 700) => page.waitForTimeout(ms)
const card = (page, name) => page.locator('.card').getByRole('button', { name, exact: true }).first()
const folder = (page, name) => page.getByRole('button', { name, exact: true }).first()

try {
  await Promise.all([healthy(workbench), healthy(standalone)])

  {
    const { context, page } = await signedIn()
    await context.storageState({ path: join(scratch, 'state.json') })
    await card(page, 'Alpine sunrise.svg').click()
    await pause(page, 1200)
    await page.screenshot({ path: join(out, 'explorer.png') })
    await context.close()
  }

  {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await page.goto(workbench)
    await card(page, 'Alpine sunrise.svg').waitFor()
    await page.getByLabel('Theme', { exact: true }).selectOption('dark')
    await page.getByRole('button', { name: 'Switch language' }).click()
    await card(page, 'Alpine sunrise.svg').click()
    await pause(page, 1000)
    await page.screenshot({ path: join(out, 'explorer-rtl-dark.png') })
    await context.close()
  }

  {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await page.goto(workbench)
    await card(page, 'Alpine sunrise.svg').waitFor()
    await page.getByLabel('Theme', { exact: true }).selectOption('payload')
    await page.getByRole('button', { name: 'Client API' }).click()
    await page.getByRole('button', { name: 'Open picker' }).click()
    const picked = page
      .getByRole('dialog')
      .locator('.card')
      .filter({ hasText: 'Alpine sunrise.svg' })
      .first()
    await picked.waitFor()
    await picked.getByRole('button', { name: 'Alpine sunrise.svg', exact: true }).click()
    await pause(page, 900)
    await page.screenshot({ path: join(out, 'picker.png') })
    await context.close()
  }

  {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      deviceScaleFactor: 2,
    })
    const page = await context.newPage()
    await page.goto(workbench)
    await card(page, 'Alpine sunrise.svg').waitFor()
    await page.getByRole('button', { name: 'Mobile' }).click()
    await page.getByRole('button', { name: 'Switch language' }).click()
    await pause(page, 900)
    await page.screenshot({ path: join(out, 'narrow-rtl.png') })
    await context.close()
  }

  {
    const big = join(scratch, 'Drone flight 4K.mp4')
    execFileSync('sh', ['-c', `head -c ${48 * 1024 * 1024} /dev/urandom > "${big}"`])
    const small = join(scratch, 'Studio portrait.svg')
    execFileSync('cp', ['apps/shared/mark.svg', small])
    const rec = await recorder('upload', async (page) => {
      await page.goto(standalone)
      await folder(page, 'Photography').click()
      await pause(page, 600)
    })
    const { page } = rec
    const cdp = await page.context().newCDPSession(page)
    // Throttle so multipart progress is visible against local MinIO.
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 20,
      downloadThroughput: 40 * 1024 * 1024,
      uploadThroughput: 12 * 1024 * 1024,
    })
    const start = rec.mark()
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    await (await chooser).setFiles([big, small])
    created.add(prefix + 'Drone flight 4K.mp4').add(prefix + 'Studio portrait.svg')
    await page.getByText('Uploads complete').waitFor({ timeout: 60_000 })
    await pause(page, 1500)
    await rec.finish('upload.gif', { start: Math.max(0, start - 400) })
  }

  {
    const rec = await recorder('share', async (page) => {
      await page.goto(standalone)
      await card(page, 'Brand guidelines.pdf').waitFor()
    })
    const { page } = rec
    const start = rec.mark()
    await pause(page, 600)
    await card(page, 'Brand guidelines.pdf').click()
    await pause(page, 1100)
    await page.getByRole('tab', { name: 'Links' }).click()
    await pause(page, 1100)
    await page.getByRole('button', { name: 'Create share link' }).click()
    await pause(page, 2400)
    await rec.finish('share-link.gif', { start: start + 200 })
  }

  {
    const rec = await recorder('locale', async (page) => {
      await page.goto(workbench)
      await card(page, 'Alpine sunrise.svg').waitFor()
    })
    const { page } = rec
    const start = rec.mark()
    await pause(page, 500)
    await folder(page, 'Design').click()
    await pause(page, 900)
    await page.getByRole('button', { name: 'Switch language' }).click()
    await pause(page, 1500)
    await page.getByRole('button', { name: 'تغییر زبان' }).click()
    await pause(page, 1200)
    await page
      .getByRole('button', { name: 'Tablet' })
      .click()
      .catch(() => {})
    await pause(page, 1300)
    await rec.finish('locale-switch.gif', { start: start + 200 })
  }

  console.log('Media written to', out)
} finally {
  await browser.close()
  await cleanup()
  for (const child of servers) child.kill()
  rmSync(scratch, { recursive: true, force: true })
}
