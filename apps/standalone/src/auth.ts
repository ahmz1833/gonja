import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { permissions, type Actor } from '@gonja/core/contracts'

const lifetime = 8 * 60 * 60
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 2, maxmem: 64 * 1024 * 1024 }, (error, hash) => {
      if (error) reject(error)
      else resolve(hash)
    }),
  )
}

export async function createAuth(username: string, password: string, secure: boolean) {
  if (!username.trim() || password.length < 12 || password.length > 512)
    throw Error('Set GONJA_ADMIN_PASSWORD to a secret between 12 and 512 characters.')
  const salt = randomBytes(24)
  const hash = await derive(password, salt)
  const cookieName = secure ? '__Host-gonja' : 'gonja'
  const cookie = (value: string, seconds: number) =>
    cookieName +
    '=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    seconds +
    (secure ? '; Secure' : '')
  const sessions = new Map<string, number>()
  const attempts = new Map<string, { start: number; count: number }>()
  const sessionId = (req: Request) =>
    req.headers
      .get('Cookie')
      ?.split(';')
      .map((s) => s.trim())
      .find((v) => v.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1) ?? ''
  let inflight = 0
  return {
    async resolveActor(req: Request): Promise<Actor | null> {
      const id = sessionId(req)
      if ((sessions.get(id) ?? 0) <= Date.now()) {
        sessions.delete(id)
        return null
      }
      return { id: username, permissions }
    },
    async login(req: Request, ip: string) {
      const now = Date.now()
      for (const [key, limit] of attempts) if (now - limit.start >= 60000) attempts.delete(key)
      for (const [key, expires] of sessions) if (now >= expires) sessions.delete(key)
      const limit = attempts.get(ip) ?? { start: now, count: 0 }
      if (inflight >= 4 || limit.count >= 10 || attempts.size >= 10000)
        return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
      attempts.set(ip, { ...limit, count: limit.count + 1 })
      const length = Number(req.headers.get('Content-Length'))
      if (
        !length ||
        length > 4096 ||
        req.headers.get('Content-Type')?.split(';')[0] !== 'application/json'
      )
        return new Response(null, { status: 400 })
      const data = await req.json().catch(() => null)
      if (
        typeof data?.username !== 'string' ||
        typeof data.password !== 'string' ||
        data.password.length > 512
      )
        return new Response(null, { status: 400 })
      inflight++
      try {
        const check = await derive(data.password, salt)
        if (!timingSafeEqual(hash, check) || data.username !== username)
          return new Response(null, { status: 401 })
      } finally {
        inflight--
      }
      attempts.delete(ip)
      sessions.delete(sessionId(req))
      if (sessions.size >= 1024) sessions.delete(sessions.keys().next().value!)
      const id = randomBytes(32).toString('base64url')
      sessions.set(id, Date.now() + lifetime * 1000)
      return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(id, lifetime) } })
    },
    logout(req: Request) {
      sessions.delete(sessionId(req))
      return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie('', 0) } })
    },
  }
}
