import { test, expect } from '@playwright/test'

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
