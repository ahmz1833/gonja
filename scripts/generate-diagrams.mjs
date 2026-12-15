import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const out = resolve(process.argv[2] ?? 'docs/media')

const themes = {
  light: {
    bg: '#ffffff',
    panel: '#f7f8fa',
    border: '#e4e7ec',
    fg: '#0f172a',
    fg2: '#475569',
    muted: '#64748b',
    accent: '#4f46e5',
    soft: '#eef0ff',
    ink: '#3730a3',
    storage: '#0e7490',
    storageSoft: '#ecfeff',
    db: '#b45309',
    dbSoft: '#fffbeb',
  },
  dark: {
    bg: '#0d1117',
    panel: '#161b22',
    border: '#30363d',
    fg: '#e6edf3',
    fg2: '#b1bac4',
    muted: '#8b949e',
    accent: '#8b8cff',
    soft: '#1f1d4a',
    ink: '#c7c8ff',
    storage: '#22d3ee',
    storageSoft: '#0c2a33',
    db: '#fbbf24',
    dbSoft: '#2d2410',
  },
}

const font = `font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"`
const mono = `font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"`

function renderArchitecture(c) {
  const text = (
    x,
    y,
    value,
    { size = 13, weight = 400, fill = c.fg, anchor = 'start', f = font } = {},
  ) =>
    `<text x="${x}" y="${y}" ${f} font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${value}</text>`

  const panel = (x, y, w, h, title, sub) => `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${c.panel}" stroke="${c.border}"/>
  ${text(x + 18, y + 28, title, { size: 14, weight: 650 })}
  ${text(x + 18, y + 46, sub, { size: 11.5, fill: c.muted })}`

  const chip = (x, y, w, h, title, sub, tone = 'accent') => {
    const stroke = tone === 'accent' ? c.accent : tone === 'storage' ? c.storage : c.db
    const fill = tone === 'accent' ? c.soft : tone === 'storage' ? c.storageSoft : c.dbSoft
    return `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-opacity=".55"/>
  ${text(x + 14, y + 23, title, { size: 12.5, weight: 600, f: mono, fill: c.fg })}
  ${text(x + 14, y + 41, sub, { size: 11.5, fill: c.fg2 })}`
  }

  const arrow = (d, { dash = false, color = c.accent } = {}) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" ${dash ? 'stroke-dasharray="6 5"' : ''} marker-end="url(#head-${color.slice(1)})"/>`

  const marker = (color) =>
    `<marker id="head-${color.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${color}"/></marker>`

  const label = (x, y, value, color = c.ink) =>
    `<rect x="${x - 4}" y="${y - 13}" width="${value.length * 6.5 + 8}" height="18" rx="5" fill="${c.bg}"/>${text(x, y, value, { size: 11.5, weight: 600, fill: color })}`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 470" width="980" height="470" role="img" aria-labelledby="title desc">
  <title id="title">Gonja architecture</title>
  <desc id="desc">The host browser embeds the Gonja explorer and client. The host server mounts the Gonja handler, which authorizes requests, records audit events and talks to S3-compatible storage. Browsers upload directly to storage through presigned URLs.</desc>
  <defs>${marker(c.accent)}${marker(c.storage)}${marker(c.db)}${marker(c.muted)}</defs>
  <rect width="980" height="470" rx="18" fill="${c.bg}"/>
  ${panel(24, 24, 292, 300, 'Browser', 'Host admin view, editor or CMS field')}
  ${chip(42, 88, 256, 54, '&lt;GonjaExplorer /&gt;', 'Explorer and modal picker, FA/EN, RTL/LTR')}
  ${chip(42, 154, 256, 54, '@gonja/ui · Shadow DOM', 'Isolated styles, --gonja-* theme tokens')}
  ${chip(42, 220, 256, 54, 'client.upload · openPicker', 'resolveUrl, setLocale, progress, cancel')}

  ${panel(352, 24, 276, 300, 'Host server', 'Next.js route, Payload, Hono or Node')}
  ${chip(370, 88, 240, 54, 'createHandler()', '/api/gonja/* · Web Request/Response')}
  ${chip(370, 154, 240, 54, 'resolveActor · guard', 'Permissions, bucket and prefix scopes')}
  ${chip(370, 220, 240, 54, '@gonja/core', 'Listing, safe moves, policies, multipart')}
  ${text(370, 302, 'createShareHandler() → /s/{token}', { size: 11.5, f: mono, fill: c.muted })}

  ${panel(664, 24, 292, 140, 'State store', 'Share links and audit trail')}
  ${chip(682, 88, 256, 54, 'PostgreSQL · SQLite', 'Own schema, safe beside Drizzle', 'db')}

  ${panel(664, 184, 292, 140, 'S3-compatible storage', 'MinIO · ArvanCloud · AWS S3')}
  ${chip(682, 246, 256, 54, 'endpoint · presignEndpoint', 'Internal SDK calls, public signed URLs', 'storage')}

  ${arrow('M298 181 H366')}
  ${label(312, 172, 'JSON')}
  ${arrow('M610 115 H678', { color: c.db })}
  ${arrow('M610 247 C640 247 646 273 678 273', { color: c.storage })}
  ${label(630, 226, 'SDK', c.storage)}

  ${arrow('M170 274 V392 H810 V328', { dash: true, color: c.storage })}
  ${label(214, 396, 'Direct presigned PUT and multipart upload: file bytes never pass through the host', c.storage)}

  <rect x="24" y="420" width="932" height="34" rx="10" fill="${c.panel}" stroke="${c.border}"/>
  ${text(42, 442, 'Revocable share link', { size: 12, weight: 650 })}
  ${text(190, 442, 'https://example.org/s/{token}  →  checks expiry, quota and revocation  →  302 to a short-lived presigned GET', { size: 12, f: mono, fill: c.fg2 })}
</svg>
`
}

mkdirSync(out, { recursive: true })
for (const [name, palette] of Object.entries(themes)) {
  writeFileSync(`${out}/architecture-${name}.svg`, renderArchitecture(palette))
}
console.log('Diagrams written to', out)
