import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renderMarkdown, type TocEntry } from './markdown.ts'
import { escapeHtml, footer, head, header, icon, REPO_URL } from './site.ts'

export const NAV: { group: string; items: string[] }[] = [
  { group: 'Getting started', items: ['overview', 'quick-start', 'requirements'] },
  { group: 'Embedding', items: ['nextjs', 'payload', 'react', 'vanilla', 'client'] },
  { group: 'Storage', items: ['providers', 'split-horizon', 'postgres', 'shares'] },
  { group: 'Operations', items: ['deployment', 'security'] },
  { group: 'Interface', items: ['theming', 'i18n'] },
  { group: 'API reference', items: ['api-core', 'api-server', 'api-ui', 'api-react'] },
]

export const SLUGS = NAV.flatMap((group) => group.items)

/** The overview doubles as the docs landing page at docs/. */
export const docPath = (slug: string) => (slug === 'overview' ? 'docs/' : `docs/${slug}/`)

export interface DocPage {
  slug: string
  title: string
  nav: string
  description: string
  html: string
  toc: TocEntry[]
}

export async function loadDoc(contentDir: string, slug: string, base: string): Promise<DocPage> {
  const source = await readFile(join(contentDir, slug + '.md'), 'utf8')
  const { html, toc, data } = await renderMarkdown(source, base)
  if (!data.title || !data.description)
    throw new Error(`[site] ${slug}.md needs a title and description`)
  return {
    slug,
    title: data.title,
    nav: data.nav ?? data.title,
    description: data.description,
    html,
    toc,
  }
}

export async function loadDocs(contentDir: string, base: string) {
  return Promise.all(SLUGS.map((slug) => loadDoc(contentDir, slug, base)))
}

function sidebar(pages: DocPage[], current: string, base: string) {
  const bySlug = new Map(pages.map((page) => [page.slug, page]))
  return NAV.map(
    ({ group, items }) => `<div class="side-group">
        <h2 class="side-title">${escapeHtml(group)}</h2>
        <ul>${items
          .map((slug) => {
            const page = bySlug.get(slug)!
            const active = slug === current
            return `<li><a href="${base}${docPath(slug)}"${active ? ' aria-current="page"' : ''}>${escapeHtml(page.nav)}</a></li>`
          })
          .join('')}</ul>
      </div>`,
  ).join('')
}

function tocList(toc: TocEntry[]) {
  const entries = toc.filter((entry) => entry.depth === 2 || entry.depth === 3)
  if (entries.length < 2) return ''
  return `<nav class="toc" aria-labelledby="toc-title">
      <h2 class="toc-title" id="toc-title">On this page</h2>
      <ul>${entries
        .map(
          (entry) =>
            `<li class="toc-d${entry.depth}"><a href="#${entry.id}">${escapeHtml(entry.text)}</a></li>`,
        )
        .join('')}</ul>
    </nav>`
}

export function docHtml(pages: DocPage[], page: DocPage, base: string) {
  const index = SLUGS.indexOf(page.slug)
  const prev = pages[index - 1]
  const next = pages[index + 1]
  const group = NAV.find((entry) => entry.items.includes(page.slug))!.group
  const pager = `<nav class="pager" aria-label="Previous and next pages">
      ${prev ? `<a class="pager-link pager-prev" href="${base}${docPath(prev.slug)}"><span>Previous</span><strong>${escapeHtml(prev.nav)}</strong></a>` : '<span></span>'}
      ${next ? `<a class="pager-link pager-next" href="${base}${docPath(next.slug)}"><span>Next</span><strong>${escapeHtml(next.nav)}</strong></a>` : '<span></span>'}
    </nav>`
  return `<!doctype html>
<html lang="en" dir="ltr">
  <head>
    ${head({ path: docPath(page.slug), title: `${page.title} · Gonja docs`, description: page.description }, base)}
    <script type="module" src="/src/docs.ts"></script>
  </head>
  <body data-page="docs" data-doc="${page.slug}">
    ${header(base, 'docs')}
    <div class="container docs-shell">
      <aside class="docs-side" id="docs-side" aria-label="Documentation">
        <nav class="side-nav" aria-label="Documentation pages">${sidebar(pages, page.slug, base)}</nav>
      </aside>
      <main id="main" class="docs-main" tabindex="-1">
        <button type="button" class="docs-menu" aria-expanded="false" aria-controls="docs-side">
          ${icon('menu')}<span>${escapeHtml(group)}</span>${icon('chevron', ' docs-menu-chevron')}<span class="docs-menu-current">${escapeHtml(page.nav)}</span>
        </button>
        <article class="prose">
          <p class="doc-eyebrow">${escapeHtml(group)}</p>
          ${page.html}
        </article>
        <div class="doc-foot">
          <a class="edit-link" href="${REPO_URL}/edit/main/apps/site/content/docs/${page.slug}.md">${icon('external')}Edit this page on GitHub</a>
        </div>
        ${pager}
      </main>
      <aside class="docs-toc">${tocList(page.toc)}</aside>
    </div>
    ${footer(base)}
  </body>
</html>
`
}
