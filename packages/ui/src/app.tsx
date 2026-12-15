import { Fragment, type ComponentChildren } from 'preact'
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  Activity,
  BrushCleaning,
  ChevronRight,
  CircleX,
  Database,
  FolderOpen,
  HardDrive,
  Menu as MenuIcon,
  RefreshCw,
  Share2,
  ShieldCheck,
  Boxes,
} from 'lucide-preact'
import type { Location, Session } from '@gonja/core/contracts'
import type { ExplorerOptions, GonjaClient, Locale } from './contracts.js'
import {
  Ctx,
  PreviewCache,
  type AppContext,
  type MenuAnchor,
  type MenuEntry,
  type ToastTone,
} from './context.js'
import { createI18n } from './i18n.js'
import { describeAssets } from './selected.js'
import { AuditView, CleanupView, PolicyView, SharesView } from './admin.js'
import { FilesView, type PickState, type ViewPrefs } from './files.js'
import { UploadQueue, UploadTray } from './uploads.js'
import { Empty, IconButton, Ltr, Menu, Spinner, Toasts, type ToastItem } from './ui.js'
import {
  availableLocations,
  copyText,
  errorInfo,
  hasPermission,
  isScoped,
  rootFor,
  sameLocation,
  scopeRoots,
} from './util.js'

export type View = 'files' | 'shares' | 'audit' | 'policy' | 'cleanup'

export interface AppProps {
  client: GonjaClient
  mode: 'explorer' | 'picker'
  locale: Locale
  options: ExplorerOptions
  shadow: ShadowRoot | null
  pick?: PickState
}

const PREFS_KEY = 'gonja:view'

function loadPrefs(mode: string): ViewPrefs {
  const fallback: ViewPrefs = { layout: 'grid', sort: 'name', order: 'asc' }
  try {
    const raw = localStorage.getItem(`${PREFS_KEY}:${mode}`)
    const parsed = raw ? (JSON.parse(raw) as Partial<ViewPrefs>) : {}
    return {
      layout: parsed.layout === 'list' ? 'list' : 'grid',
      sort: parsed.sort === 'size' || parsed.sort === 'date' ? parsed.sort : 'name',
      order: parsed.order === 'desc' ? 'desc' : 'asc',
    }
  } catch {
    return fallback
  }
}

export function App({ client, mode, locale, options, shadow, pick }: AppProps) {
  const i18n = useMemo(() => createI18n(locale), [locale])
  const { t } = i18n
  const [session, setSession] = useState<Session | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [location, setLocation] = useState<Location | null>(null)
  const [prefix, setPrefix] = useState('')
  const [view, setView] = useState<View>('files')
  const [navOpen, setNavOpen] = useState(false)
  const [prefs, setPrefsState] = useState<ViewPrefs>(() => loadPrefs(mode))
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; entries: MenuEntry[] } | null>(null)
  const [dialogs, setDialogs] = useState<
    { id: number; render: (close: () => void) => ComponentChildren }[]
  >([])
  const counter = useRef(0)
  const previews = useMemo(() => new PreviewCache(client), [client])
  const queue = useMemo(
    () => new UploadQueue(client, Math.min(4, client.options.concurrency ?? 3)),
    [client],
  )
  const [sessionNonce, setSessionNonce] = useState(0)

  useEffect(() => () => queue.cancelAll(), [queue])

  useEffect(() => {
    let alive = true
    setSessionError(null)
    client.request('session', {}).then(
      (value) => {
        if (!alive) return
        setSession(value)
        const locations = availableLocations(value)
        const wanted = options.location ?? client.options.location
        const initial = locations.find((entry) => sameLocation(entry, wanted)) ?? locations[0] ?? null
        setLocation(initial ? { profileId: initial.profileId, bucket: initial.bucket } : null)
        const roots = scopeRoots(value)
        const requested = options.prefix ?? client.options.prefix
        setPrefix(
          requested !== undefined &&
            (requested === '' || requested.endsWith('/')) &&
            rootFor(requested, roots) !== null
            ? requested
            : roots[0]!,
        )
      },
      (error) => {
        if (alive) setSessionError(errorInfo(error).message)
      },
    )
    return () => {
      alive = false
    }
  }, [client, sessionNonce])

  const setPrefs = (next: ViewPrefs) => {
    setPrefsState(next)
    try {
      localStorage.setItem(`${PREFS_KEY}:${mode}`, JSON.stringify(next))
    } catch {
      /* storage unavailable */
    }
  }

  const toast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = ++counter.current
    setToasts((items) => [...items.slice(-2), { id, message, tone }])
    setTimeout(
      () => setToasts((items) => items.filter((item) => item.id !== id)),
      tone === 'error' ? 5200 : 3000,
    )
  }, [])
  const openMenu = useCallback(
    (anchor: MenuAnchor, entries: MenuEntry[]) => setMenu({ anchor, entries }),
    [],
  )
  const closeMenu = useCallback(() => setMenu(null), [])
  const showDialog = useCallback((render: (close: () => void) => ComponentChildren) => {
    const id = ++counter.current
    setDialogs((items) => [...items, { id, render }])
  }, [])
  const copy = useCallback(
    async (text: string) => {
      const ok = await copyText(text, shadow)
      toast(ok ? t('copied') : t('copyFailed'), ok ? 'success' : 'error')
    },
    [shadow, t],
  )

  const roots = useMemo(() => scopeRoots(session), [session])
  const scopeRoot = rootFor(prefix, roots) ?? roots[0]!
  const scoped = isScoped(session)
  const locations = useMemo(() => availableLocations(session), [session])
  const can = useCallback(
    (permission: Parameters<typeof hasPermission>[1]) => hasPermission(session, permission),
    [session],
  )
  const showSidebar = mode === 'explorer' || locations.length > 1

  const goLocation = (next: Location) => {
    setLocation({ profileId: next.profileId, bucket: next.bucket })
    setPrefix(roots[0]!)
    setView('files')
    setNavOpen(false)
  }
  const goView = (next: View) => {
    setView(next)
    setNavOpen(false)
  }

  const layers = (
    <>
      {dialogs.map((dialog) => (
        <Fragment key={dialog.id}>
          {dialog.render(() => setDialogs((items) => items.filter((item) => item.id !== dialog.id)))}
        </Fragment>
      ))}
      {menu && <Menu anchor={menu.anchor} entries={menu.entries} onClose={closeMenu} />}
      <Toasts items={toasts} />
    </>
  )

  if (sessionError || !session || (!location && session)) {
    return (
      <div class="frame">
        <div
          class={`app ${mode}`}
          style={{
            gridTemplateColumns: 'minmax(0,1fr)',
            background: mode === 'picker' ? 'var(--c-surface)' : undefined,
          }}
        >
          <div style={{ display: 'grid', placeItems: 'center', minHeight: '320px' }}>
            {sessionError ? (
              <Empty
                icon={CircleX}
                tone="error"
                title={t('error')}
                text={sessionError}
                action={
                  <button type="button" class="btn" onClick={() => setSessionNonce((n) => n + 1)}>
                    <RefreshCw size={15} />
                    {t('tryAgain')}
                  </button>
                }
              />
            ) : session && !location ? (
              <Empty icon={Database} title={t('noLocations')} />
            ) : (
              <Spinner size={22} />
            )}
          </div>
        </div>
      </div>
    )
  }

  const context: AppContext = {
    client,
    i18n,
    t,
    session,
    location: location!,
    mode,
    can,
    scoped,
    toast,
    openMenu,
    showDialog,
    previews,
    copy,
    shadow,
  }

  const actor = session.actor
  const readOnly = !['object:upload', 'object:mutate', 'object:delete'].some((permission) =>
    actor.permissions.includes(permission as never),
  )
  const profiles = session.profiles.filter((profile) =>
    locations.some((entry) => entry.profileId === profile.id),
  )
  const manage: { view: View; icon: typeof Share2; label: string }[] = []
  if (mode === 'explorer') {
    if (can('link:share')) manage.push({ view: 'shares', icon: Share2, label: t('shares') })
    if (can('audit:read')) manage.push({ view: 'audit', icon: Activity, label: t('activity') })
    if (can('policy:read') && !scoped)
      manage.push({ view: 'policy', icon: ShieldCheck, label: t('policy') })
    if (can('upload:cleanup') && !scoped)
      manage.push({ view: 'cleanup', icon: BrushCleaning, label: t('cleanup') })
  }
  const activeView = manage.some((item) => item.view === view) ? view : 'files'

  const sidebar = showSidebar && (
    <nav class="sidebar" aria-label={t('locations')}>
      {mode === 'explorer' && (
        <div class="brand">
          <div class="brand-mark">
            <Boxes size={17} strokeWidth={2} aria-hidden="true" />
          </div>
          <span class="brand-name">{t('appName')}</span>
        </div>
      )}
      {mode === 'explorer' && (
        <div class="side-group">
          <button
            type="button"
            class="nav-item"
            aria-current={activeView === 'files'}
            onClick={() => goView('files')}
          >
            <FolderOpen size={17} strokeWidth={1.75} />
            {t('files')}
          </button>
        </div>
      )}
      <div class="side-label">{t('locations')}</div>
      <div class="side-group">
        {profiles.map((profile) => (
          <Fragment key={profile.id}>
            {profiles.length > 1 && (
              <div class="profile-label">
                <HardDrive size={13} aria-hidden="true" />
                <span class="truncate">{profile.label ?? profile.id}</span>
              </div>
            )}
            {locations
              .filter((entry) => entry.profileId === profile.id)
              .map((entry) => {
                const current = sameLocation(entry, location)
                return (
                  <button
                    key={entry.bucket}
                    type="button"
                    class="nav-item"
                    aria-current={current && (activeView === 'files' || mode === 'picker')}
                    onClick={() =>
                      current
                        ? (setView('files'), setPrefix(roots[0]!), setNavOpen(false))
                        : goLocation(entry)
                    }
                    title={entry.bucket}
                  >
                    <Database size={16} strokeWidth={1.75} />
                    <Ltr class="truncate">{entry.bucket}</Ltr>
                    {current && activeView !== 'files' && (
                      <ChevronRight size={14} class="count flip" aria-hidden="true" />
                    )}
                  </button>
                )
              })}
          </Fragment>
        ))}
      </div>
      {scoped && (
        <>
          <div class="side-label">{t('scopedTo')}</div>
          <div class="scope-chips">
            {roots.map((root) => (
              <span key={root} class="chip outline">
                <Ltr class="mono">{root || '/'}</Ltr>
              </span>
            ))}
          </div>
        </>
      )}
      {manage.length > 0 && (
        <>
          <div class="side-label">{t('manage')}</div>
          <div class="side-group">
            {manage.map((item) => (
              <button
                key={item.view}
                type="button"
                class="nav-item"
                aria-current={activeView === item.view}
                onClick={() => goView(item.view)}
              >
                <item.icon size={17} strokeWidth={1.75} />
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
      {mode === 'explorer' && (
        <div class="side-footer">
          <div class="actor-card">
            <div class="avatar" aria-hidden="true">
              {(actor.label ?? actor.id).trim().charAt(0) || '?'}
            </div>
            <div class="actor-meta">
              <span class="actor-sub">{t('signedInAs')}</span>
              <bdi dir="auto" class="actor-name truncate">
                {actor.label ?? actor.id}
              </bdi>
            </div>
            {readOnly && (
              <span class="chip outline" style={{ marginInlineStart: 'auto' }}>
                {t('readOnly')}
              </span>
            )}
          </div>
        </div>
      )}
    </nav>
  )

  const adminView = activeView !== 'files' && (
    <div class="workspace">
      <div class="main">
        <header class="header">
          <div class="header-row top">
            <IconButton
              icon={MenuIcon}
              label={t('menu')}
              onClick={() => setNavOpen(true)}
              class="only-narrow"
            />
            <nav class="crumbs">
              <button type="button" class="crumb crumb-root" onClick={() => goView('files')}>
                <Database size={16} aria-hidden="true" />
                <Ltr>{location!.bucket}</Ltr>
              </button>
              <ChevronRight size={15} class="crumb-sep flip" aria-hidden="true" />
              <span class="crumb current" aria-current="page">
                {manage.find((item) => item.view === activeView)?.label}
              </span>
            </nav>
          </div>
        </header>
        <div class="content" key={JSON.stringify([location!.profileId, location!.bucket, scopeRoot])}>
          {activeView === 'shares' && <SharesView prefix={scopeRoot} />}
          {activeView === 'audit' && <AuditView prefix={scopeRoot} />}
          {activeView === 'policy' && <PolicyView />}
          {activeView === 'cleanup' && <CleanupView prefix={scopeRoot} />}
        </div>
      </div>
    </div>
  )

  return (
    <Ctx.Provider value={context}>
      <div class="frame">
        <div class={`app ${mode}${showSidebar ? ' with-sidebar' : ''}${navOpen ? ' nav-open' : ''}`}>
          {sidebar}
          {showSidebar && <div class="scrim" onClick={() => setNavOpen(false)} />}
          {activeView === 'files' ? (
            <FilesView
              key={JSON.stringify([location!.profileId, location!.bucket, prefix])}
              prefix={prefix}
              setPrefix={(next) => {
                setPrefix(next)
                setNavOpen(false)
              }}
              prefs={prefs}
              setPrefs={setPrefs}
              queue={queue}
              pick={pick}
              onUse={
                mode === 'explorer' && options.onSelect
                  ? (asset) =>
                      void describeAssets(client, [asset]).then(([selected]) =>
                        options.onSelect?.(selected!),
                      )
                  : undefined
              }
              onOpenNav={showSidebar ? () => setNavOpen(true) : undefined}
            />
          ) : (
            adminView
          )}
        </div>
        <UploadTray queue={queue} />
      </div>
      {layers}
    </Ctx.Provider>
  )
}
