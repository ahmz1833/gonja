import { createContext, type ComponentChildren } from 'preact'
import { useContext } from 'preact/hooks'
import type { Location, Permission, Session, Target } from '@gonja/core/contracts'
import type { GonjaClient } from './contracts.js'
import type { I18n, Translate } from './i18n.js'
import { limiter } from './util.js'

export type IconType = import('lucide-preact').LucideIcon

export interface MenuItem {
  label: string
  icon?: IconType
  onSelect: () => void
  danger?: boolean
  checked?: boolean
  disabled?: boolean
}
export type MenuEntry = MenuItem | 'separator' | { heading: string }
export type MenuAnchor = HTMLElement | { x: number; y: number }

export type ToastTone = 'info' | 'success' | 'error'

export interface AppContext {
  client: GonjaClient
  i18n: I18n
  t: Translate
  session: Session
  location: Location
  mode: 'explorer' | 'picker'
  can: (permission: Permission) => boolean
  scoped: boolean
  toast: (message: string, tone?: ToastTone) => void
  openMenu: (anchor: MenuAnchor, entries: MenuEntry[]) => void
  showDialog: (render: (close: () => void) => ComponentChildren) => void
  previews: PreviewCache
  copy: (text: string) => Promise<void>
  shadow: ShadowRoot | null
}

export const Ctx = createContext<AppContext | null>(null)

export function useApp(): AppContext {
  const value = useContext(Ctx)
  if (!value) throw new Error('Gonja context is missing')
  return value
}

/** Caches signed preview URLs and limits concurrent signing requests. */
export class PreviewCache {
  private cache = new Map<string, { at: number; value: Promise<string> }>()
  private run = limiter(4)
  constructor(
    private client: GonjaClient,
    private ttl = 45_000,
  ) {}

  get(target: Target, version = ''): Promise<string> {
    const id = `${target.profileId}\u0000${target.bucket}\u0000${target.key}\u0000${version}`
    const hit = this.cache.get(id)
    if (hit && Date.now() - hit.at < this.ttl) return hit.value
    const value = this.run(() =>
      this.client.request('preview', {
        profileId: target.profileId,
        bucket: target.bucket,
        key: target.key,
      }),
    ).then((result) => result.url)
    value.catch(() => this.cache.delete(id))
    this.cache.set(id, { at: Date.now(), value })
    if (this.cache.size > 800) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    return value
  }

  forget(target: Target) {
    const prefix = `${target.profileId}\u0000${target.bucket}\u0000${target.key}\u0000`
    for (const id of this.cache.keys()) if (id.startsWith(prefix)) this.cache.delete(id)
  }
}
