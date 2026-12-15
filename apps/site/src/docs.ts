import './fonts.ts'
import './styles/tokens.css'
import './styles/base.css'
import './styles/site.css'
import './styles/docs.css'
import { initSite } from './lib/site.ts'

initSite()

const menu = document.querySelector<HTMLButtonElement>('.docs-menu')
const side = document.getElementById('docs-side')
if (menu && side) {
  const setOpen = (open: boolean) => {
    menu.setAttribute('aria-expanded', String(open))
    side.toggleAttribute('data-open', open)
  }
  menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'))
  side.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setOpen(false)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && side.hasAttribute('data-open')) {
      setOpen(false)
      menu.focus()
    }
  })
}

const current = side?.querySelector<HTMLElement>('[aria-current="page"]')
if (side && current && side.scrollHeight > side.clientHeight)
  side.scrollTop = current.offsetTop - side.clientHeight / 2

const links = new Map(
  [...document.querySelectorAll<HTMLAnchorElement>('.toc a')].map((link) => [link.hash.slice(1), link]),
)
if (links.size) {
  const headings = [...links.keys()]
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => !!el)
  let active: HTMLAnchorElement | undefined
  const update = () => {
    const offset = 120
    let current = headings[0]
    for (const heading of headings)
      if (heading.getBoundingClientRect().top - offset <= 0) current = heading
    const link = current && links.get(current.id)
    if (link === active) return
    active?.removeAttribute('aria-current')
    link?.setAttribute('aria-current', 'location')
    active = link
  }
  update()
  window.addEventListener('scroll', update, { passive: true })
}
