import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import type { Action, Input, Output } from '@gonja/core/contracts'

export const origin = 'http://127.0.0.1:4310'
export const location = { profileId: 'local', bucket: 'public-assets' }
export const unique = () => 'e2e-' + randomUUID().slice(0, 12)
export const target = (key: string) => ({ ...location, key })
export const rpc = (page: Page, action: string, data: unknown, role = 'super_admin') =>
  page.request.post('/api/gonja/' + action, { data, headers: { Origin: origin, 'x-gonja-role': role } })

export async function api<K extends Action>(page: Page, action: K, input: Input<K>): Promise<Output<K>> {
  const response = await rpc(page, action, input)
  expect(response.status(), await response.text()).toBe(200)
  return response.json()
}

export async function seed(page: Page, key: string, body = 'sample') {
  const signed = await api(page, 'signPut', {
    ...target(key),
    contentType: 'text/plain',
    size: Buffer.byteLength(body),
  })
  const result = await page.request.put(signed.url, { data: Buffer.from(body), headers: signed.headers })
  expect(result.status(), await result.text()).toBe(200)
  await api(page, 'confirmUpload', target(key))
}

export async function remove(page: Page, ...keys: string[]) {
  for (const key of keys) await api(page, 'remove', target(key))
}
