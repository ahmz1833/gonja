import './fonts.ts'
import './styles/tokens.css'
import './styles/base.css'
import './styles/site.css'
import './styles/explorer.css'
import { initSite } from './lib/site.ts'

initSite()

const host = document.getElementById('hero-explorer')
if (host) {
  let started = false
  const start = () => {
    if (started) return
    started = true
    observer.disconnect()
    void import('./demo/hero.ts').then(({ mountHero }) => mountHero(host))
  }
  const observer = new IntersectionObserver(
    (entries) => entries.some((e) => e.isIntersecting) && start(),
    {
      rootMargin: '240px',
    },
  )
  observer.observe(host)
}
