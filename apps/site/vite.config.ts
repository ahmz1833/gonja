import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { docHtml, docPath, loadDocs, SLUGS } from './build/docs.ts'
import { codeBlock, getHighlighter } from './build/markdown.ts'
import { footer, head, header, VERSION, type PageMeta, type Section } from './build/site.ts'
import { snippets } from './build/snippets.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = resolve(here, '../..')
const contentDir = resolve(here, 'content/docs')

/** GitHub Pages serves the project under /gonja/. Override with SITE_BASE or BASE_PATH, e.g. SITE_BASE=/ for a root domain. */
const PAGES_BASE = '/gonja/'
const normalizeBase = (value: string) => {
  const prefixed = value.startsWith('/') ? value : '/' + value
  return prefixed.endsWith('/') ? prefixed : prefixed + '/'
}

const STATIC_PAGES: Record<string, PageMeta & { section: Section }> = {
  '/index.html': {
    path: '',
    section: 'home',
    title: 'Gonja — the embeddable S3 asset manager',
    description:
      'Gonja is an editor-agnostic S3 asset manager for MinIO, ArvanCloud, AWS S3 and other S3-compatible storage. Embed a bilingual explorer and picker in your admin or run it standalone with Docker.',
  },
  '/demo/index.html': {
    path: 'demo/',
    section: 'demo',
    title: 'Live demo · Gonja',
    description:
      'Try the real Gonja explorer and modal picker in your browser against an in-memory mock. No S3 bucket, no server, nothing leaves the page.',
  },
}

function gonjaPages(): Plugin {
  let config: ResolvedConfig
  const virtualHtml = new Map<string, string>()
  for (const slug of SLUGS) virtualHtml.set(resolve(here, docPath(slug), 'index.html'), slug)

  let docsCache: Promise<Awaited<ReturnType<typeof loadDocs>>> | undefined
  async function renderDoc(slug: string) {
    docsCache ??= loadDocs(contentDir, config.base)
    const pages = await docsCache
    return docHtml(
      pages,
      pages.find((page) => page.slug === slug)!,
      config.base,
    )
  }

  return {
    name: 'gonja-site-pages',
    enforce: 'pre',
    config(_user, { command, isPreview }) {
      const input: Record<string, string> = {
        main: resolve(here, 'index.html'),
        demo: resolve(here, 'demo/index.html'),
      }
      for (const [file, slug] of virtualHtml) input['doc-' + slug] = file
      const envBase = process.env.SITE_BASE || process.env.BASE_PATH
      return {
        base: normalizeBase(envBase || (command === 'build' || isPreview ? PAGES_BASE : '/')),
        build: { rollupOptions: { input } },
      }
    },
    configResolved(resolved) {
      config = resolved
    },
    resolveId(id) {
      const file = id.startsWith(here) ? id : resolve(here, id.replace(/^\//, ''))
      if (virtualHtml.has(file)) return file
    },
    async load(id) {
      const slug = virtualHtml.get(id)
      if (slug) return renderDoc(slug)
    },
    configureServer(server) {
      server.watcher.add(contentDir)
      server.watcher.on('change', (file) => {
        if (file.startsWith(contentDir) || file.includes('/build/')) {
          docsCache = undefined
          server.ws.send({ type: 'full-reload' })
        }
      })
      server.middlewares.use(async (req, res, next) => {
        try {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const base = config.base
          if (!url.pathname.startsWith(base)) return next()
          const rest = url.pathname.slice(base.length)
          const match = /^docs(?:\/([a-z0-9-]+))?\/?$/.exec(rest)
          if (!match) return next()
          if (!rest.endsWith('/')) {
            res.statusCode = 301
            res.setHeader('Location', base + rest + '/')
            return res.end()
          }
          const slug = match[1] ?? 'overview'
          if (!SLUGS.includes(slug) || (match[1] && slug === 'overview')) return next()
          const html = await server.transformIndexHtml(url.pathname, await renderDoc(slug))
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(html)
        } catch (error) {
          next(error)
        }
      })
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        const meta = STATIC_PAGES[ctx.path]
        let out = html
        if (meta) {
          out = out
            .replace('<!--@head-->', head(meta, config.base))
            .replace('<!--@header-->', header(config.base, meta.section))
            .replace('<!--@footer-->', footer(config.base))
        }
        if (out.includes('<!--@code:')) {
          const hl = await getHighlighter()
          out = out.replace(/<!--@code:([a-z-]+)-->/g, (_m, name: string) => {
            const snippet = snippets[name]
            if (!snippet) throw new Error(`[site] unknown snippet "${name}"`)
            return codeBlock(hl, snippet.code, snippet)
          })
        }
        return out.replaceAll('%BASE%', config.base).replaceAll('%VERSION%', VERSION)
      },
    },
  }
}

export default defineConfig({
  root: here,
  plugins: [gonjaPages()],
  server: { port: 4320, fs: { allow: [repoRoot] } },
  preview: { port: 4320 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
  },
})
