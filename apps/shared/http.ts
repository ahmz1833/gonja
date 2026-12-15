import { serve } from '@hono/node-server'
import { readFile, readdir } from 'node:fs/promises'
import { join, extname } from 'node:path'
import type { StateStore } from '@gonja/core/contracts'

interface Options {
  name: 'standalone' | 'workbench'
  port: number
  origin: string
  hostname: string
  store: StateStore
  api: (request: Request) => Promise<Response>
  share?: (request: Request) => Promise<Response>
  auth?: {
    login: (request: Request, ip: string) => Promise<Response>
    logout: (request: Request) => Response
  }
}
const security = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; connect-src 'self' https: http:; media-src 'self' blob: https: http:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
}
const types: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}
export async function start({ name, api, share, auth, origin, hostname, port, store }: Options) {
  const url = new URL(origin)
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol))
    throw Error('GONJA_ORIGIN must be an HTTP(S) origin without a trailing slash.')
  if (!auth && !['127.0.0.1', 'localhost'].includes(url.hostname))
    throw Error('The workbench only accepts loopback hosts.')
  const root = join('apps', name, 'dist', 'public')
  const files = new Map<string, Buffer<ArrayBuffer>>()
  for (const file of await readdir(root))
    if (types[extname(file)]) files.set('/' + file, await readFile(join(root, file)))

  async function route(req: Request, ip: string): Promise<Response> {
    const path = new URL(req.url).pathname
    if (path === '/healthz') return new Response('ok')
    if (req.headers.get('host') !== url.host) return new Response('Invalid host', { status: 403 })
    if (req.method === 'POST') {
      if (req.headers.get('origin') !== origin)
        return Response.json(
          { error: { code: 'ORIGIN', message: 'Invalid request origin.' } },
          { status: 403 },
        )
      if (auth && path === '/auth/login') return auth.login(req, ip)
      if (auth && path === '/auth/logout') return auth.logout(req)
    }
    if (share && /^\/s\/[^/]+$/.test(path)) return share(req)
    if (path.startsWith('/api/gonja/')) return api(req)
    const key = path === '/' ? '/index.html' : path
    const body = files.get(key)
    if (body && (req.method === 'GET' || req.method === 'HEAD'))
      return new Response(req.method === 'HEAD' ? null : body, {
        headers: { 'Content-Type': types[extname(key)] },
      })
    return new Response('Not found', { status: 404 })
  }
  const server = serve(
    {
      hostname,
      port,
      overrideGlobalObjects: false,
      async fetch(req, env) {
        try {
          const result = await route(req, env.incoming.socket.remoteAddress ?? 'unknown')
          const headers = new Headers(result.headers)
          for (const [key, value] of Object.entries(security)) headers.set(key, value)
          return new Response(result.body, { status: result.status, headers })
        } catch (error) {
          console.error(
            'Failed to process request',
            error instanceof Error ? error.name : 'Unknown error',
          )
          return new Response('Request failed', { status: 500, headers: security })
        }
      },
    },
    () => console.log('Gonja ' + name + ' is listening at ' + origin),
  )
  const close = () => server.close(() => void store.close?.())
  process.once('SIGTERM', close)
  process.once('SIGINT', close)
}
