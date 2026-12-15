export type SiteTheme = 'light' | 'dark'

const THEME_KEY = 'gonja.site.theme'
const media = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<(theme: SiteTheme) => void>()

export function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function storageSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* storage can be unavailable in private windows */
  }
}

export const currentTheme = (): SiteTheme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

function applyTheme(next: SiteTheme) {
  document.documentElement.dataset.theme = next
  const toggle = document.querySelector<HTMLButtonElement>('[data-action="theme"]')
  toggle?.setAttribute('aria-label', next === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')
  for (const listener of listeners) listener(next)
}

export function onThemeChange(listener: (theme: SiteTheme) => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function initTheme() {
  const stored = storageGet(THEME_KEY)
  applyTheme(stored === 'light' || stored === 'dark' ? stored : media.matches ? 'dark' : 'light')
  media.addEventListener('change', () => {
    const explicit = storageGet(THEME_KEY)
    if (explicit !== 'light' && explicit !== 'dark') applyTheme(media.matches ? 'dark' : 'light')
  })
  document.querySelector('[data-action="theme"]')?.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark'
    // Picking the system theme again returns to following the system.
    storageSet(THEME_KEY, next === (media.matches ? 'dark' : 'light') ? null : next)
    applyTheme(next)
  })
}

function initHeader() {
  const header = document.querySelector<HTMLElement>('.site-header')
  const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')
  const nav = document.getElementById('site-nav')
  const onScroll = () => header?.toggleAttribute('data-elevated', window.scrollY > 8)
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  if (!toggle || !nav) return
  const setOpen = (open: boolean) => {
    toggle.setAttribute('aria-expanded', String(open))
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
    header?.toggleAttribute('data-menu-open', open)
  }
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'))
  nav.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setOpen(false)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false)
      toggle.focus()
    }
  })
}

export function announce(message: string) {
  const live = document.getElementById('live-region')
  if (live) live.textContent = message
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;opacity:0;inset-inline-start:-9999px'
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}

function initCopyButtons() {
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-copy-from], [data-copy-code]')
    if (!button) return
    const source = button.dataset.copyFrom
      ? document.getElementById(button.dataset.copyFrom)
      : button.closest('.code-block')?.querySelector('pre')
    const ok = await copyText(source?.textContent ?? '')
    const label = button.querySelector('.copy-label')
    button.dataset.state = ok ? 'copied' : 'failed'
    if (label) label.textContent = ok ? 'Copied' : 'Failed'
    announce(ok ? 'Copied to clipboard' : 'Copy failed')
    window.setTimeout(() => {
      delete button.dataset.state
      if (label) label.textContent = 'Copy'
    }, 1600)
  })
}

function initTabs() {
  for (const root of document.querySelectorAll<HTMLElement>('[data-tabs]')) {
    const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    const select = (tab: HTMLButtonElement, focus = false) => {
      for (const other of tabs) {
        const selected = other === tab
        other.setAttribute('aria-selected', String(selected))
        other.tabIndex = selected ? 0 : -1
        const panel = document.getElementById(other.getAttribute('aria-controls')!)
        if (panel) panel.hidden = !selected
      }
      if (focus) tab.focus()
    }
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => select(tab))
      tab.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (step) select(tabs[(index + step + tabs.length) % tabs.length]!, true)
        if (event.key === 'Home') select(tabs[0]!, true)
        if (event.key === 'End') select(tabs.at(-1)!, true)
      })
    })
  }
}

export function initSite() {
  initTheme()
  initHeader()
  initCopyButtons()
  initTabs()
}
