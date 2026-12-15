import { Marked, type Tokens } from 'marked'
import { createHighlighter, type Highlighter } from 'shiki'
import { escapeHtml, icon } from './site.ts'

const LANGS = [
  'ts',
  'tsx',
  'js',
  'json',
  'bash',
  'css',
  'yaml',
  'dockerfile',
  'sql',
  'html',
  'ini',
] as const
const ALIASES: Record<string, string> = { sh: 'bash', shell: 'bash', typescript: 'ts', env: 'ini' }
const LABELS: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  json: 'JSON',
  bash: 'Shell',
  css: 'CSS',
  yaml: 'YAML',
  dockerfile: 'Dockerfile',
  sql: 'SQL',
  html: 'HTML',
  ini: 'Env',
  text: 'Text',
}

let highlighter: Promise<Highlighter> | undefined
export function getHighlighter() {
  highlighter ??= createHighlighter({
    themes: ['github-light-default', 'github-dark-default'],
    langs: [...LANGS],
  })
  return highlighter
}

export interface CodeOptions {
  lang: string
  title?: string
}

export function codeBlock(hl: Highlighter, code: string, { lang, title }: CodeOptions) {
  const resolved = ALIASES[lang] ?? lang
  const known = (LANGS as readonly string[]).includes(resolved)
  const html = hl.codeToHtml(code.replace(/\n$/, ''), {
    lang: known ? resolved : 'text',
    themes: { light: 'github-light-default', dark: 'github-dark-default' },
    defaultColor: false,
  })
  const label = LABELS[known ? resolved : 'text'] ?? resolved
  const head = title
    ? `<span class="code-title">${escapeHtml(title)}</span>`
    : `<span class="code-title code-title-lang">${escapeHtml(label)}</span>`
  return `<figure class="code-block" data-lang="${escapeHtml(resolved)}">
<figcaption class="code-head">${head}${title ? `<span class="code-lang">${escapeHtml(label)}</span>` : ''}<button type="button" class="copy-btn" data-copy-code aria-label="Copy code">${icon('copy', ' copy-idle')}${icon('check', ' copy-done')}<span class="copy-label">Copy</span></button></figcaption>
${html}
</figure>`
}

export interface TocEntry {
  id: string
  text: string
  depth: number
}

export interface Rendered {
  html: string
  toc: TocEntry[]
  data: Record<string, string>
}

export function frontmatter(source: string) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(source)
  const data: Record<string, string> = {}
  if (!match) return { data, body: source }
  for (const line of match[1].split('\n')) {
    const at = line.indexOf(':')
    if (at > 0) {
      const value = line.slice(at + 1).trim()
      data[line.slice(0, at).trim()] = value.replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  return { data, body: source.slice(match[0].length) }
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const ALERTS: Record<string, { label: string; icon: string }> = {
  NOTE: { label: 'Note', icon: 'info' },
  TIP: { label: 'Tip', icon: 'sparkle' },
  IMPORTANT: { label: 'Important', icon: 'info' },
  WARNING: { label: 'Warning', icon: 'alert' },
}

export async function renderMarkdown(source: string, base: string): Promise<Rendered> {
  const hl = await getHighlighter()
  const { data, body } = frontmatter(source)
  const toc: TocEntry[] = []
  const seen = new Map<string, number>()
  const marked = new Marked({ gfm: true })
  marked.use({
    renderer: {
      code({ text, lang = '' }: Tokens.Code) {
        const [name = 'text', ...rest] = lang.trim().split(/\s+/)
        const title = /title="([^"]+)"/.exec(rest.join(' '))?.[1]
        return codeBlock(hl, text, { lang: name, title })
      },
      heading({ tokens, depth }: Tokens.Heading) {
        const inner = this.parser.parseInline(tokens)
        if (depth === 1) return `<h1>${inner}</h1>`
        const plain = inner.replace(/<[^>]+>/g, '')
        let id = slugify(plain) || 'section'
        const count = seen.get(id) ?? 0
        seen.set(id, count + 1)
        if (count) id += '-' + count
        if (depth <= 3) toc.push({ id, text: plain, depth })
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">${icon('hash')}</a>${inner}</h${depth}>`
      },
      link({ href, title, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens)
        const external = /^https?:\/\//.test(href)
        const target = href.startsWith('/') && !href.startsWith('//') ? base + href.slice(1) : href
        const attrs = title ? ` title="${escapeHtml(title)}"` : ''
        return `<a href="${escapeHtml(target)}"${attrs}${external ? ' class="ext"' : ''}>${inner}</a>`
      },
      blockquote({ tokens, text }: Tokens.Blockquote) {
        const alert = /^\[!(NOTE|TIP|IMPORTANT|WARNING)\]\s*/.exec(text)
        if (!alert) return `<blockquote>${this.parser.parse(tokens)}</blockquote>`
        const kind = ALERTS[alert[1]]
        return `<aside class="callout callout-${alert[1].toLowerCase()}"><p class="callout-title">${icon(kind.icon)}${kind.label}</p>${this.parser.parse(tokens).replace(/^<p>\[![A-Z]+\]\s*/, '<p>')}</aside>`
      },
      table(token: Tokens.Table) {
        const cell = (c: Tokens.TableCell, tag: 'th' | 'td') =>
          `<${tag}${c.align ? ` style="text-align:${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`
        const head = token.header.map((c) => cell(c, 'th')).join('')
        const rows = token.rows
          .map((row) => `<tr>${row.map((c) => cell(c, 'td')).join('')}</tr>`)
          .join('')
        return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
      },
    },
  })
  const html = await marked.parse(body)
  return { html, toc, data }
}
