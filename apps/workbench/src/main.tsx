import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  CodeXml,
  FolderOpen,
  Monitor,
  Palette,
  Shield,
  Smartphone,
  Tablet,
  Upload,
  X,
} from 'lucide-react'
import { createClient, type GonjaClient, type Locale, type SelectedAsset } from '@gonja/ui'
import '@gonja/ui/payload.css'
import { Brand, Library, useLocale } from '../../shared/frame.js'
import './style.css'

type Strings = ReturnType<typeof useLocale>['t']
function Harness({
  client,
  t,
  close,
  refresh,
  pinned,
  setPinned,
}: {
  client: GonjaClient
  t: Strings
  close: () => void
  refresh: () => void
  pinned?: Locale
  setPinned: (locale?: Locale) => void
}) {
  const [multiple, setMultiple] = useState(true)
  const [accept, setAccept] = useState('')
  const [result, setResult] = useState<string>('')
  const [asset, setAsset] = useState<SelectedAsset>()
  const [progress, setProgress] = useState<number>()
  const abort = useRef<AbortController>(null)
  const file = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'client' | 'audit' | 'shares'>('client')
  const [history, setHistory] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (mode === 'client') return
    const controller = new AbortController()
    const update = async () => {
      try {
        const { actor, profiles } = await client.request('session', {}, controller.signal)
        const events = (
          await Promise.all(
            profiles.flatMap((p) =>
              p.buckets.map((b) =>
                client.request(
                  mode,
                  {
                    profileId: p.id,
                    bucket: b.name,
                    prefix: actor.allowedPrefixes?.[0] ?? '',
                    limit: 10,
                  },
                  controller.signal,
                ),
              ),
            ),
          )
        ).flat()
        if (!controller.signal.aborted)
          setHistory(events.length ? JSON.stringify(events, null, 2) : t.noActivity)
      } catch {
        if (!controller.signal.aborted) setHistory(t.denied)
      }
    }
    setHistory('')
    void update()
    const timer = setInterval(update, 3000)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [client, mode, t])
  useEffect(() => () => abort.current?.abort(), [])
  async function run(action: () => Promise<unknown>) {
    setProgress(undefined)
    setBusy(true)
    try {
      setResult(JSON.stringify(await action(), null, 2))
    } catch (error) {
      setResult(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  async function pick() {
    const selected = await client.openPicker({ multiple, accept })
    setAsset(selected?.[0])
    return selected
  }
  async function upload(item: File) {
    const controller = new AbortController()
    abort.current = controller
    const uploaded = await client.upload(item, setProgress, { signal: controller.signal })
    setAsset(uploaded)
    refresh()
    return uploaded
  }
  return (
    <aside className="panel" aria-label={t.client}>
      <div className="panel-title">
        <h2>
          <CodeXml size={18} />
          {t.client}
        </h2>
        <button className="plain" aria-label={t.close} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="segment modes">
        {(['client', 'audit', 'shares'] as const).map((key) => (
          <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
            {t[key]}
          </button>
        ))}
      </div>
      {mode === 'client' ? (
        <>
          <div className="choices">
            <select aria-label={t.filter} onChange={(e) => setAccept(e.target.value)} value={accept}>
              <option value="">{t.all}</option>
              <option value="image/*">{t.images}</option>
              <option value=".pdf">PDF</option>
            </select>
            <label>
              <input
                type="checkbox"
                checked={multiple}
                onChange={(e) => setMultiple(e.target.checked)}
              />{' '}
              {t.multiple}
            </label>
            <select
              aria-label={t.explorerLocale}
              value={pinned ?? ''}
              onChange={(e) => setPinned((e.target.value || undefined) as Locale | undefined)}
            >
              <option value="">{t.followClient}</option>
              <option value="en">{t.english}</option>
              <option value="fa">{t.persian}</option>
            </select>
          </div>
          <div className="actions">
            <button className="primary" onClick={() => run(pick)} disabled={busy}>
              <FolderOpen size={15} />
              {t.pick}
            </button>
            <input
              type="file"
              ref={file}
              hidden
              accept={accept}
              aria-label={t.upload}
              onChange={(event) => {
                const item = event.target.files?.[0]
                event.target.value = ''
                if (item) void run(() => upload(item))
              }}
            />
            <button onClick={() => file.current?.click()} disabled={busy}>
              <Upload size={15} />
              {t.upload}
            </button>
          </div>
          {progress !== undefined && (
            <div className="progress">
              <progress max={100} value={progress} />
              <bdi>{progress}%</bdi>
              {busy && <button onClick={() => abort.current?.abort()}>{t.cancel}</button>}
            </div>
          )}
          {asset && (
            <button disabled={busy} onClick={() => run(() => client.resolveUrl(asset))}>
              {t.preview}
            </button>
          )}
          <div className="panel-title">
            <strong>{t.output}</strong>
            <button
              className="plain"
              onClick={() => {
                setAsset(undefined)
                setResult('')
                setProgress(undefined)
              }}
            >
              {t.reset}
            </button>
          </div>
          {result ? (
            <pre dir="ltr" data-testid="client-result">
              {result}
            </pre>
          ) : (
            <p>{t.response}</p>
          )}
        </>
      ) : (
        <pre dir="ltr">{history}</pre>
      )}
    </aside>
  )
}

function App() {
  const { locale, setLocale, t, switcher } = useLocale()
  const [pinned, setPinned] = useState<Locale>()
  const initialLocale = useRef(locale)
  const [role, setRole] = useState('super_admin')
  const [theme, setTheme] = useState('light')
  const [width, setWidth] = useState(0)
  const [panel, setPanel] = useState(false)
  const [revision, refresh] = useState(0)
  const client = useMemo(
    () =>
      createClient({
        baseUrl: '/api/gonja',
        locale: initialLocale.current,
        headers: { 'x-gonja-role': role },
        multipartThreshold: 6 * 1024 ** 2,
        partSize: 5 * 1024 ** 2,
        themeRoot: document.body,
      }),
    [role],
  )
  // A host language switch updates mounted surfaces in place instead of recreating the client.
  useEffect(() => client.setLocale(locale), [client, locale])
  useEffect(() => {
    // The modal picker makes the header inert, so QA can still switch languages while it is open.
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && event.code === 'KeyL') {
        event.preventDefault()
        setLocale((current) => (current === 'fa' ? 'en' : 'fa'))
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [setLocale])
  useEffect(() => {
    document.body.dataset.theme = theme
    document.body.classList.toggle('gonja-payload', theme === 'payload')
  }, [theme])
  return (
    <>
      <header className="topbar">
        <Brand label={t.workbench} />
        <div className="controls">
          <label className="dropdown">
            <Shield size={15} />
            <select aria-label={t.role} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="super_admin">{t.roleAdmin}</option>
              <option value="asset_manager">{t.roleManager}</option>
              <option value="editor">{t.roleEditor}</option>
              <option value="viewer">{t.roleViewer}</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <label className="dropdown">
            <Palette size={15} />
            <select aria-label={t.theme} value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="light">{t.light}</option>
              <option value="dark">{t.dark}</option>
              <option value="payload">{t.payload}</option>
              <option value="brand">{t.brand}</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <div className="segment">
            {(
              [
                [0, t.wide, Monitor],
                [768, t.medium, Tablet],
                [380, t.small, Smartphone],
              ] as const
            ).map(([value, title, Icon]) => (
              <button
                key={value}
                title={title}
                aria-label={title}
                aria-pressed={width === value}
                onClick={() => setWidth(value)}
              >
                <Icon size={16} />
              </button>
            ))}
          </div>
          {switcher}
          <button className="api" aria-expanded={panel} onClick={() => setPanel(!panel)}>
            <CodeXml size={17} />
            {t.client}
          </button>
        </div>
      </header>
      <div className="workspace">
        <main className={width ? 'stage contained' : 'stage'}>
          <div
            data-testid="container"
            className={theme === 'payload' ? 'sample gonja-payload' : 'sample'}
            style={{ maxWidth: width || 'none' }}
          >
            <Library client={client} locale={pinned} key={revision} />
          </div>
        </main>
        {panel && (
          <Harness
            key={role}
            client={client}
            t={t}
            close={() => setPanel(false)}
            refresh={() => refresh((n) => n + 1)}
            pinned={pinned}
            setPinned={setPinned}
          />
        )}
      </div>
    </>
  )
}
createRoot(document.getElementById('app')!).render(<App />)
