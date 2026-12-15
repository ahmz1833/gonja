import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterAll, expect, it } from 'vitest'

const browserGlobals = [
  'window',
  'document',
  'HTMLElement',
  'customElements',
  'CSSStyleSheet',
  'navigator',
] as const
const touched: string[] = []
const saved = new Map<string, PropertyDescriptor | undefined>()
for (const name of browserGlobals) {
  saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
  // Node defines `navigator`, so every name is replaced by a recorder that reads as undefined.
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      touched.push(name)
      return undefined
    },
  })
}
afterAll(() => {
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete (globalThis as Record<string, unknown>)[name]
  }
})

it('imports the built entry points without touching browser globals', async () => {
  const ui = await import('@gonja/ui')
  const client = await import('@gonja/ui/client')
  const react = await import('@gonja/react')
  expect(touched).toEqual([])
  expect(typeof ui.mountExplorer).toBe('function')
  expect(typeof client.createClient).toBe('function')
  expect(typeof react.GonjaExplorer).toBe('function')
})

it('renders GonjaExplorer and GonjaPickerModal to a string on the server', async () => {
  const { createClient } = await import('@gonja/ui/client')
  const { GonjaExplorer, GonjaPickerModal } = await import('@gonja/react')
  const client = createClient({ baseUrl: '/api/gonja', locale: 'fa' })
  const html = renderToString(createElement(GonjaExplorer, { client, locale: 'en', height: 480 }))
  expect(html).toContain('data-gonja-root')
  expect(html).toContain('height:480px')
  expect(
    renderToString(createElement(GonjaPickerModal, { client, open: true, onClose: () => {} })),
  ).toBe('')
  client.setLocale('en')
  expect(client.locale).toBe('en')
  expect(touched).toEqual([])
})

it("keeps the 'use client' directive at the top of the built React entry", async () => {
  const source = await readFile(new URL('../../packages/react/dist/index.js', import.meta.url), 'utf8')
  expect(source.startsWith("'use client';")).toBe(true)
})
