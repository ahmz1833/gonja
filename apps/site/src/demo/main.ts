import '../fonts.ts'
import '../styles/tokens.css'
import '../styles/base.css'
import '../styles/site.css'
import '../styles/explorer.css'
import '../styles/demo.css'
import { mountExplorer, type Asset, type Locale } from '@gonja/ui'
import { announce, initSite } from '../lib/site.ts'
import { createMockClient, type MockGonjaClient, type SelectedAsset } from './mock-client.ts'
import { seedBuckets } from './seed.ts'

initSite()

const stage = document.getElementById('demo-stage')!
const host = document.getElementById('demo-explorer')!
const output = document.getElementById('output')!
const hint = document.getElementById('output-hint')!

const params = new URLSearchParams(location.search)
let locale: Locale = params.get('lang') === 'fa' ? 'fa' : 'en'
let client: MockGonjaClient
let dispose: (() => void) | undefined

/** The shape most editor asset adapters expect. */
interface AdapterAsset {
  url: string
  key: string
  mimeType: string
  sizeBytes: number
}

async function toAdapterAsset(asset: Asset): Promise<AdapterAsset> {
  const selected = asset as SelectedAsset
  return {
    url: await client.resolveUrl(asset, { mode: asset.publicUrl ? 'public' : 'preview' }),
    key: asset.key,
    mimeType: selected.mimeType ?? asset.contentType ?? 'application/octet-stream',
    sizeBytes: asset.size,
  }
}

function show(title: string, value: unknown, tone: 'ok' | 'muted' | 'error' = 'ok') {
  hint.hidden = true
  const entry = document.createElement('section')
  entry.className = `output-entry output-${tone}`
  const head = document.createElement('h3')
  head.textContent = title
  const time = document.createElement('time')
  time.textContent = new Date().toLocaleTimeString('en-GB')
  head.append(time)
  const pre = document.createElement('pre')
  pre.textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  entry.append(head, pre)
  output.prepend(entry)
  announce(title)
}

function mount() {
  dispose?.()
  host.dataset.state = 'loading'
  host.replaceChildren()
  // TODO: once client.setLocale lands in @gonja/ui, switch locales live instead of remounting.
  client.options.locale = locale
  dispose = mountExplorer(host, client, { locale })
  host.dataset.state = 'ready'
  host.dataset.locale = locale
}

async function boot() {
  client?.dispose()
  client = createMockClient({
    profileId: 'demo',
    profileLabel: 'In-browser demo',
    buckets: await seedBuckets(),
    locale,
    themeRoot: stage,
  })
  mount()
}

function radios(attribute: string, apply: (value: string) => void) {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(`[${attribute}]`)]
  const select = (value: string) => {
    for (const button of buttons)
      button.setAttribute('aria-checked', String(button.getAttribute(attribute) === value))
    apply(value)
  }
  for (const button of buttons)
    button.addEventListener('click', () => select(button.getAttribute(attribute)!))
  return select
}

const selectLocale = radios('data-locale', (value) => {
  if (value === locale) return
  locale = value === 'fa' ? 'fa' : 'en'
  const url = new URL(location.href)
  if (locale === 'fa') url.searchParams.set('lang', 'fa')
  else url.searchParams.delete('lang')
  history.replaceState(null, '', url)
  mount()
})
radios('data-demo-theme', (value) => {
  stage.dataset.theme = value
})
radios('data-width', (value) => {
  stage.dataset.width = value
})

document.getElementById('open-picker')!.addEventListener('click', async () => {
  const picked = await client.openPicker({ multiple: true, locale })
  if (!picked) {
    show('openPicker() → null', 'The picker was dismissed.', 'muted')
    return
  }
  show(`openPicker() → ${picked.length} asset${picked.length === 1 ? '' : 's'}`, {
    assets: picked,
    adapter: await Promise.all(picked.map(toAdapterAsset)),
  })
})

document.getElementById('client-upload')!.addEventListener('change', async (event) => {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const progress: number[] = []
  try {
    const asset = await client.upload(file, (percent) => progress.push(percent), { overwrite: true })
    show('upload() → asset', {
      asset,
      progress: progress.join(' → '),
      adapter: await toAdapterAsset(asset),
    })
    mount()
  } catch (error) {
    show('upload() failed', (error as Error).message, 'error')
  }
})

document.getElementById('reset-demo')!.addEventListener('click', () => {
  void boot().then(() => show('Demo reset', 'Sample buckets restored.', 'muted'))
})

document.getElementById('clear-output')!.addEventListener('click', () => {
  output.replaceChildren()
  hint.hidden = false
})

async function redeemFromHash() {
  const match = /^#s\/([A-Za-z0-9_-]{32})$/.exec(location.hash)
  if (!match || !client) return
  history.replaceState(null, '', location.pathname + location.search)
  try {
    const url = await client.redeemShare(match[1]!)
    show('GET /s/{token} → 302', { location: url, note: 'Counted against the share quota.' })
  } catch (error) {
    show('GET /s/{token} → 410', (error as Error).message, 'error')
  }
}
window.addEventListener('hashchange', () => void redeemFromHash())

selectLocale(locale)
void boot()
