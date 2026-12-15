import { useEffect, useState } from 'react'
import { Languages } from 'lucide-react'
import type { GonjaClient, Locale } from '@gonja/ui'
import { GonjaExplorer } from '@gonja/react'
import { locales } from './locale.js'
import './frame.css'

export function useLocale() {
  const [locale, setLocale] = useState<Locale>(() =>
    localStorage.getItem('locale') === 'fa' ? 'fa' : 'en',
  )
  useEffect(() => {
    localStorage.setItem('locale', locale)
    document.documentElement.lang = locale
    document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr'
  }, [locale])
  const t = locales[locale]
  const switcher = (
    <button
      className="plain"
      aria-label={t.changeLocale}
      title={t.changeLocale}
      aria-keyshortcuts="Alt+Shift+L"
      onClick={() => setLocale(locale === 'fa' ? 'en' : 'fa')}
    >
      <Languages size={17} />
      {locale === 'en' ? 'FA' : 'EN'}
    </button>
  )
  return { locale, setLocale, t, switcher }
}
export function Brand({ label }: { label?: string }) {
  return (
    <div className="wordmark">
      <img alt="" src="/mark.svg" width={32} height={32} />
      <bdi dir="ltr">Gonja</bdi>
      {label && <span>{label}</span>}
    </div>
  )
}
export function Library({ client, locale }: { client: GonjaClient; locale?: Locale }) {
  return (
    <div id="explorer">
      <GonjaExplorer client={client} locale={locale} style={{ height: '100%', minHeight: 'inherit' }} />
    </div>
  )
}
