import { test, expect } from '@playwright/test'
import { remove, seed, target, unique } from './helpers.js'

const url = 'http://127.0.0.1:4311'
test('standalone signs in, rejects cross-origin mutations and expires the session on logout', async ({
  page,
}) => {
  const request = () =>
    page.request.post(url + '/api/gonja/session', { data: {}, headers: { origin: url } })
  expect((await request()).status()).toBe(401)
  await page.goto(url)
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('invalid')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Password').fill('gonja-browser-tests')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Campaign notes.md', { exact: true }).first()).toBeVisible()
  expect((await request()).status()).toBe(200)
  expect(
    (
      await page.request.post(url + '/api/gonja/session', {
        data: {},
        headers: { origin: 'https://other.example' },
      })
    ).status(),
  ).toBe(403)
  expect((await page.context().cookies()).some((c) => c.httpOnly && c.sameSite === 'Strict')).toBe(true)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByLabel('Username')).toBeVisible()
  expect((await request()).status()).toBe(401)
})

test('standalone shares serve the same bytes and revocation at the root and API mounts', async ({
  page,
  request,
}) => {
  const key = unique() + '.txt'
  const body = 'standalone share content'
  const post = (path: string, data: unknown) =>
    page.request.post(url + path, { data, headers: { origin: url } })
  const login = await post('/auth/login', { username: 'admin', password: 'gonja-browser-tests' })
  expect(login.status()).toBe(204)
  await seed(page, key, body)
  try {
    const response = await post('/api/gonja/createShare', { ...target(key), ttlSeconds: 60 })
    expect(response.status()).toBe(200)
    const grant = await response.json()
    expect(grant.url).toBe(url + '/s/' + grant.token)
    const mounts = [grant.url, url + '/api/gonja/s/' + grant.token]
    const redirect = await request.get(grant.url, { maxRedirects: 0 })
    expect(redirect.status()).toBe(302)
    expect(redirect.headers()['x-frame-options']).toBe('DENY')
    expect(redirect.headers()['referrer-policy']).toBe('no-referrer')
    expect(
      (await request.post(grant.url, { headers: { origin: 'https://other.example' } })).status(),
    ).toBe(403)
    for (const mount of mounts) {
      const file = await request.get(mount)
      expect(file.status()).toBe(200)
      expect(await file.body()).toEqual(Buffer.from(body))
    }
    expect((await post('/api/gonja/revokeShare', { token: grant.token })).status()).toBe(200)
    for (const mount of mounts) expect((await request.get(mount)).status()).toBe(410)
  } finally {
    await remove(page, key)
    await post('/auth/logout', {})
  }
})
