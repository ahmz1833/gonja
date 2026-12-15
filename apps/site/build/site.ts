import core from '@gonja/core/package.json' with { type: 'json' }

export const SITE_URL = (process.env.SITE_URL ?? 'https://ahmz1833.github.io/gonja/').replace(
  /\/?$/,
  '/',
)
export const REPO_URL = 'https://github.com/ahmz1833/gonja'
export const VERSION = core.version

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface PageMeta {
  /** Path below the base, without a leading slash: '', 'demo/', 'docs/quick-start/'. */
  path: string
  title: string
  description: string
}

export type Section = 'home' | 'demo' | 'docs'

/** Runs before first paint so the stored or system theme never flashes. */
const prepaint = `(function(){var d=document.documentElement;try{var t=localStorage.getItem('gonja.site.theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=t}catch(e){d.dataset.theme='light'}})()`

export function head(meta: PageMeta, base: string) {
  const url = SITE_URL + meta.path
  const title = escapeHtml(meta.title)
  const description = escapeHtml(meta.description)
  return `<meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="#f7f8fb" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0a0c14" media="(prefers-color-scheme: dark)" />
    <link rel="canonical" href="${url}" />
    <link rel="icon" href="${base}favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="${base}apple-touch-icon.png" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Gonja" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE_URL}og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="The Gonja mark, three stacked layers, beside the words: Every bucket, one cabinet." />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${SITE_URL}og.png" />
    <script>${prepaint}</script>`
}

const icon = (id: string, extra = '') =>
  `<svg class="i${extra}" aria-hidden="true"><use href="#i-${id}" /></svg>`
export { icon }

const stroke = (d: string) =>
  `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</g>`

/** Icon paths follow the Lucide set (ISC). */
const symbols: Record<string, string> = {
  github: `<path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.82 1.19 3.08 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/>`,
  arrow: stroke('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  copy: stroke(
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  ),
  check: stroke('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  menu: stroke('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  close: stroke('<path d="M6 6l12 12M18 6 6 18"/>'),
  sun: stroke(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ),
  moon: stroke('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/>'),
  external: stroke(
    '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  ),
  upload: stroke(
    '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/>',
  ),
  move: stroke(
    '<path d="M4 7.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9.5a2 2 0 0 0-2-2h-6.5L9.8 5.3A1 1 0 0 0 9 5H6a2 2 0 0 0-2 2.5Z"/><path d="M9 13.5h6M12.5 11l2.5 2.5-2.5 2.5"/>',
  ),
  link: stroke(
    '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  ),
  shield: stroke(
    '<path d="M12 21s7.5-3.2 7.5-9.5V5.8L12 3 4.5 5.8v5.7C4.5 17.8 12 21 12 21Z"/><path d="m9 12 2 2 4-4"/>',
  ),
  languages: stroke('<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>'),
  palette: stroke(
    '<path d="M12 21a9 9 0 1 1 9-9c0 2.2-1.8 3.5-4 3.5h-1.6a1.9 1.9 0 0 0-1.4 3.2c.4.5.6 1 .6 1.4 0 .5-.6.9-2.6.9Z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7" r="1" fill="currentColor"/><circle cx="15.5" cy="7.5" r="1" fill="currentColor"/>',
  ),
  plug: stroke('<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4"/>'),
  database: stroke(
    '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  ),
  server: stroke(
    '<rect x="3.5" y="3.5" width="17" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/><path d="M7.5 7h.01M7.5 17h.01"/>',
  ),
  browser: stroke(
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M6.5 6.5h.01M9 6.5h.01"/>',
  ),
  bucket: stroke(
    '<path d="M4 6.5h16l-1.7 12.1a2 2 0 0 1-2 1.7H7.7a2 2 0 0 1-2-1.7L4 6.5Z"/><ellipse cx="12" cy="6.5" rx="8" ry="2.5"/>',
  ),
  layers: stroke('<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12.5 9 5 9-5M3 17l9 5 9-5"/>'),
  terminal: stroke(
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15H17"/>',
  ),
  book: stroke(
    '<path d="M4 19.5V5a2 2 0 0 1 2-2h13v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H19v-5"/>',
  ),
  play: stroke('<path d="M7 4.5v15l12.5-7.5L7 4.5Z"/>'),
  sparkle: stroke(
    '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.4 2.4M15.3 15.3l2.4 2.4M6.3 17.7l2.4-2.4M15.3 8.7l2.4-2.4"/>',
  ),
  key: stroke(
    '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.8-8.8M16.5 6.5l2.5 2.5M14 9l2 2"/>',
  ),
  globe: stroke(
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  ),
  info: stroke('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>'),
  alert: stroke(
    '<path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.5M12 17h.01"/>',
  ),
  hash: stroke('<path d="M5 9h14M5 15h14M10 3 8 21M16 3l-2 18"/>'),
  chevron: stroke('<path d="m9 6 6 6-6 6"/>'),
}

const mark = `<symbol id="i-mark" viewBox="0 0 40 40"><rect width="40" height="40" rx="12" fill="#5146e5"/><path d="m20 6 13 7-13 7-13-7z" fill="#fff"/><path d="m7 17 13 7 13-7v5l-13 7-13-7z" fill="#c8cbff"/><path d="m7 25 13 7 13-7v4l-13 7-13-7z" fill="#929bff" transform="translate(1.5 0) scale(.925 .96)"/></symbol>`

export function sprite() {
  const body = Object.entries(symbols)
    .map(([id, d]) => `<symbol id="i-${id}" viewBox="0 0 24 24">${d}</symbol>`)
    .join('')
  return `<svg width="0" height="0" class="sprite" aria-hidden="true" focusable="false">${mark}${body}</svg>`
}

export function header(base: string, active: Section) {
  const link = (path: string, label: string, section: Section) =>
    `<a href="${base}${path}"${active === section ? ' aria-current="page"' : ''}>${label}</a>`
  return `${sprite()}
    <a class="skip-link" href="#main">Skip to content</a>
    <div id="live-region" class="sr-only" aria-live="polite"></div>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="${base}" aria-label="Gonja home">
          <svg class="brand-mark" aria-hidden="true"><use href="#i-mark" /></svg>
          <span class="wordmark">Gonja</span>
          <span class="version-pill">v${VERSION}</span>
        </a>
        <nav class="site-nav" id="site-nav" aria-label="Primary">
          ${link('docs/', 'Docs', 'docs')}
          ${link('demo/', 'Live demo', 'demo')}
          <a href="${base}docs/api-server/">API</a>
          <a href="${REPO_URL}/releases" class="nav-ext">Releases</a>
        </nav>
        <div class="header-actions">
          <button type="button" class="icon-btn theme-toggle" data-action="theme" aria-label="Switch to dark theme" title="Switch theme">
            ${icon('sun', ' when-dark')}${icon('moon', ' when-light')}
          </button>
          <a class="icon-btn" href="${REPO_URL}" aria-label="Gonja on GitHub" title="GitHub">${icon('github')}</a>
          <button type="button" class="icon-btn menu-toggle" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu">
            ${icon('menu', ' when-closed')}${icon('close', ' when-open')}
          </button>
        </div>
      </div>
    </header>`
}

export function footer(base: string) {
  return `<footer class="site-footer">
      <div class="container footer-grid">
        <div class="footer-brand">
          <a class="brand" href="${base}" aria-label="Gonja home">
            <svg class="brand-mark" aria-hidden="true"><use href="#i-mark" /></svg>
            <span class="wordmark">Gonja</span>
          </a>
          <p>An editor-agnostic S3 asset manager for MinIO, ArvanCloud, AWS S3 and other S3-compatible storage.</p>
          <p class="footer-legal">Free software under the GNU GPL v3.0 only.</p>
        </div>
        <nav class="footer-col" aria-label="Documentation">
          <h2>Docs</h2>
          <a href="${base}docs/quick-start/">Quick start</a>
          <a href="${base}docs/nextjs/">Next.js</a>
          <a href="${base}docs/payload/">Payload CMS</a>
          <a href="${base}docs/deployment/">Deployment</a>
        </nav>
        <nav class="footer-col" aria-label="Reference">
          <h2>Reference</h2>
          <a href="${base}docs/api-core/">@gonja/core</a>
          <a href="${base}docs/api-server/">@gonja/server</a>
          <a href="${base}docs/api-ui/">@gonja/ui</a>
          <a href="${base}docs/api-react/">@gonja/react</a>
        </nav>
        <nav class="footer-col" aria-label="Project">
          <h2>Project</h2>
          <a href="${REPO_URL}">GitHub</a>
          <a href="${REPO_URL}/issues">Issues</a>
          <a href="${REPO_URL}/blob/main/LICENSE">License</a>
          <a href="${base}demo/">Live demo</a>
        </nav>
      </div>
    </footer>`
}
