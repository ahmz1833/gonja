import { createRoot } from 'react-dom/client'
import { useState, useEffect, useMemo, type FormEvent } from 'react'
import { ArrowRight, LogOut } from 'lucide-react'
import { createClient } from '@gonja/ui'
import { GonjaExplorer } from '@gonja/react'
import { Brand, useLocale } from '../../shared/frame.js'
import './style.css'

function App() {
  const { locale, t, switcher } = useLocale()
  const client = useMemo(() => createClient({ baseUrl: '/api/gonja', locale }), [locale])
  const [user, setUser] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let mounted = true
    const refresh = () =>
      client
        .request('session', {})
        .then(({ actor }) => {
          if (mounted) setUser(actor.label ?? actor.id)
        })
        .catch((e) => {
          if (mounted && (e.status === 401 || user === null)) setUser('')
        })
    if (user === null) void refresh()
    const timer = setInterval(refresh, 60000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [client, user])
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(values)),
      })
      if (!response.ok) setError(response.status === 429 ? t.wait : t.invalid)
      else setUser(String(values.get('username')))
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    setBusy(true)
    try {
      const result = await fetch('/auth/logout', { method: 'POST' })
      if (!result.ok) throw Error()
      setUser('')
    } catch {
      window.alert(t.failed)
    } finally {
      setBusy(false)
    }
  }
  if (user === null) return null
  if (user)
    return (
      <>
        <header className="topbar">
          <Brand label={t.library} />
          <div className="controls">
            {switcher}
            <bdi className="account">{user}</bdi>
            <button onClick={logout} disabled={busy}>
              <LogOut size={15} />
              {t.signOut}
            </button>
          </div>
        </header>
        <main>
          <GonjaExplorer client={client} height="100%" />
        </main>
      </>
    )
  return (
    <main className="sign-in">
      <div className="auth-head">
        <Brand />
        {switcher}
      </div>
      <form onSubmit={login}>
        <div className="illustration" aria-hidden="true">
          <div className="stack">
            <i />
            <i />
            <i />
          </div>
        </div>
        <section>
          <h1>{t.welcome}</h1>
          <p>{t.hint}</p>
          <label>
            {t.username}
            <input
              className="field"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              required
              dir="ltr"
            />
          </label>
          <label>
            {t.password}
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              dir="ltr"
            />
          </label>
          {error && <div role="alert">{error}</div>}
          <button disabled={busy} className="primary">
            {t.signIn}
            <ArrowRight size={16} />
          </button>
        </section>
      </form>
    </main>
  )
}
createRoot(document.getElementById('app')!).render(<App />)
