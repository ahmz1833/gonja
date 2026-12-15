import { test, expect } from 'vitest'
import { createAuth } from '../../apps/standalone/src/auth.js'
const url = 'https://assets.example.org/'
const password = 'correct-credentials'
function login(secret: string) {
  const body = JSON.stringify({ username: 'admin', password: secret })
  return new Request(url, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
  })
}
test('refuses an unconfigured password', async () => {
  await expect(createAuth('admin', '', true)).rejects.toThrow()
})
test('issues secure server-side sessions, rejects forged cookies and invalidates on logout', async () => {
  const auth = await createAuth('admin', password, true)
  expect((await auth.login(login('wrong'), 'client')).status).toBe(401)
  const response = await auth.login(login(password), 'client')
  expect(response.status).toBe(204)
  const cookie = response.headers.get('set-cookie')!
  for (const word of ['__Host-gonja=', 'HttpOnly', 'SameSite=Strict', 'Secure'])
    expect(cookie).toContain(word)
  const req = new Request(url, { headers: { cookie: cookie.split(';')[0] } })
  expect((await auth.resolveActor(req))?.id).toBe('admin')
  expect(
    await auth.resolveActor(new Request(url, { headers: { cookie: '__Host-gonja=admin' } })),
  ).toBeNull()
  expect(auth.logout(req).headers.get('set-cookie')).toContain('Max-Age=0')
  expect(await auth.resolveActor(req)).toBeNull()
})
test('limits attempts before processing oversized requests', async () => {
  const auth = await createAuth('admin', password, false)
  for (let i = 0; i < 10; i++)
    expect((await auth.login(login('x'.repeat(6000)), 'foo')).status).toBe(400)
  expect((await auth.login(login(password), 'foo')).status).toBe(429)
})
