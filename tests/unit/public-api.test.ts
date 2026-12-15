import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { createClient } from '@gonja/ui/client'
import { GonjaExplorer, GonjaPickerModal, openGonjaPicker } from '@gonja/react'

it('can render explorer and picker bindings with no document or browser globals', async () => {
  const client = createClient({ baseUrl: '/api/gonja' })
  expect(renderToString(createElement(GonjaExplorer, { client }))).toContain('data-gonja-root')
  expect(
    renderToString(createElement(GonjaPickerModal, { client, open: true, onClose: () => {} })),
  ).toBe('')
  expect(await openGonjaPicker(client)).toBeNull()
  expect(await client.openPicker()).toBeNull()
})
it('rejects invalid browser multipart settings', () => {
  for (const invalid of [{ partSize: 16 }, { concurrency: 0 }, { multipartThreshold: -1 }])
    expect(() => createClient({ baseUrl: '/api/gonja', ...invalid })).toThrow(RangeError)
})
