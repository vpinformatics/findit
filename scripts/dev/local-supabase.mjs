#!/usr/bin/env node
/**
 * LOCAL TEST HARNESS – a Supabase-shaped API for offline development / verification.
 *
 *   /rest/v1/*       → real PostgREST in front of the real migrated Postgres (RLS is genuinely enforced)
 *   /auth/v1/*       → small GoTrue emulation (email+password, refresh, recover, logout) writing auth.users
 *   /storage/v1/*    → file store; every upload is authorised by the REAL storage.objects RLS policies
 *   /functions/v1/*  → proxies to the real Deno Edge Functions (see start-local-stack.sh)
 *
 * NOT a replacement for Supabase: no Realtime, no email delivery, no OAuth. Use a real project for production.
 */
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'

const PORT = Number(process.env.GATEWAY_PORT ?? 54321)
const REST = process.env.POSTGREST_URL ?? 'http://127.0.0.1:3001'
const FN_BASE_PORT = Number(process.env.FN_BASE_PORT ?? 54331)
const FUNCTIONS = { 'analyze-image': FN_BASE_PORT, 'ai-rescore': FN_BASE_PORT + 1 }
const SECRET = process.env.JWT_SECRET ?? 'super-secret-jwt-token-with-at-least-32-characters-long'
const STORE = process.env.STORAGE_DIR ?? '/tmp/findit-storage'
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/findit_test', max: 5 })
fs.mkdirSync(STORE, { recursive: true })

const b64u = (b) => Buffer.from(b).toString('base64url')
const sign = (payload) => {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const p = b64u(JSON.stringify(payload))
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`
}
const verify = (tok) => {
  try {
    const [h, p, s] = tok.split('.')
    const ok = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') === s
    const pl = JSON.parse(Buffer.from(p, 'base64url').toString())
    return ok && (!pl.exp || pl.exp > Date.now() / 1000) ? pl : null
  } catch { return null }
}
export const ANON_KEY = sign({ role: 'anon', iss: 'supabase-local', exp: 4102444800 })
export const SERVICE_KEY = sign({ role: 'service_role', iss: 'supabase-local', exp: 4102444800 })

const hashPw = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString('hex')}` }
const checkPw = (pw, stored) => { const [, salt, h] = (stored ?? '').split('$'); return !!h && crypto.timingSafeEqual(Buffer.from(h, 'hex'), crypto.scryptSync(pw, salt, 32)) }

const userJson = (u) => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at,
  phone: '', confirmed_at: u.email_confirmed_at, last_sign_in_at: u.last_sign_in_at,
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: u.raw_user_meta_data ?? {},
  identities: [{ id: u.id, user_id: u.id, identity_data: { sub: u.id, email: u.email }, provider: 'email' }],
  created_at: u.created_at, updated_at: u.updated_at,
})
const session = (u) => {
  const now = Math.floor(Date.now() / 1000)
  const access = sign({ aud: 'authenticated', role: 'authenticated', sub: u.id, email: u.email, iat: now, exp: now + 3600 })
  const refresh = sign({ typ: 'refresh', sub: u.id, jti: crypto.randomUUID(), exp: now + 86400 * 30 })
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: userJson(u) }
}
const authErr = (res, status, code, msg) => send(res, status, { code: status, error_code: code, msg, message: msg })

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-upsert, prefer, accept-profile, content-profile, range, x-supabase-api-version, cache-control, accept',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
  'Access-Control-Expose-Headers': 'content-range, content-location',
}
function send(res, status, body, headers = {}) {
  const data = body === undefined ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
  res.writeHead(status, { ...CORS, ...(typeof body === 'object' && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers })
  res.end(data)
}
const readBody = (req) => new Promise((resolve) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(Buffer.concat(c))) })
const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
const getUser = async (req) => {
  const pl = verify(bearer(req)); if (!pl?.sub || pl.role !== 'authenticated') return null
  return (await db.query('select * from auth.users where id = $1', [pl.sub])).rows[0] ?? null
}

async function auth(req, res, url, sub) {
  const body = req.method === 'GET' || req.method === 'DELETE' ? {} : JSON.parse((await readBody(req)).toString() || '{}')
  if (sub === 'signup' && req.method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(email)) return authErr(res, 422, 'validation_failed', 'Unable to validate email address: invalid format')
    if (String(body.password ?? '').length < 6) return authErr(res, 422, 'weak_password', 'Password should be at least 6 characters.')
    try {
      const { rows } = await db.query(
        `insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data, last_sign_in_at)
         values ($1, $2, now(), $3, now()) returning *`, [email, hashPw(body.password), body.data ?? {}])
      return send(res, 200, session(rows[0]))
    } catch (e) {
      if (e.code === '23505') return authErr(res, 422, 'user_already_exists', 'User already registered')
      console.error(e); return authErr(res, 500, 'unexpected_failure', e.message)
    }
  }
  if (sub === 'token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type')
    if (grant === 'password') {
      const { rows } = await db.query('select * from auth.users where email = $1', [String(body.email ?? '').trim().toLowerCase()])
      if (!rows[0] || !checkPw(String(body.password ?? ''), rows[0].encrypted_password)) return authErr(res, 400, 'invalid_credentials', 'Invalid login credentials')
      await db.query('update auth.users set last_sign_in_at = now() where id = $1', [rows[0].id])
      return send(res, 200, session(rows[0]))
    }
    if (grant === 'refresh_token') {
      const pl = verify(body.refresh_token ?? ''); if (!pl?.sub) return authErr(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token')
      const { rows } = await db.query('select * from auth.users where id = $1', [pl.sub])
      return rows[0] ? send(res, 200, session(rows[0])) : authErr(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token')
    }
  }
  if (sub === 'user') {
    const u = await getUser(req); if (!u) return authErr(res, 401, 'bad_jwt', 'invalid JWT')
    if (req.method === 'GET') return send(res, 200, userJson(u))
    if (req.method === 'PUT') {
      if (body.password) await db.query('update auth.users set encrypted_password = $2, updated_at = now() where id = $1', [u.id, hashPw(body.password)])
      if (body.data) await db.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2::jsonb where id = $1', [u.id, body.data])
      return send(res, 200, userJson((await db.query('select * from auth.users where id = $1', [u.id])).rows[0]))
    }
  }
  if (sub === 'logout') return send(res, 204)
  if (sub === 'recover' && req.method === 'POST') {
    const { rows } = await db.query('select * from auth.users where email = $1', [String(body.email ?? '').trim().toLowerCase()])
    if (rows[0]) { const s = session(rows[0]); console.log(`[mail] password recovery for ${rows[0].email}: #access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer&type=recovery`) }
    return send(res, 200, {})
  }
  return authErr(res, 404, 'not_found', `Unsupported auth route: ${req.method} ${sub}`)
}

const BUCKETS = {}
async function storage(req, res, url, rest) {
  const m = rest.match(/^object\/(public\/)?([^/]+)\/(.+)$/)
  if (req.method === 'GET' && m?.[1]) {                                    // public download
    const f = path.join(STORE, m[2], decodeURIComponent(m[3]))
    if (!f.startsWith(STORE) || !fs.existsSync(f)) return send(res, 404, { error: 'not_found', message: 'Object not found' })
    return send(res, 200, fs.readFileSync(f), { 'Content-Type': mimeOf(f), 'Cache-Control': 'public, max-age=3600' })
  }
  const user = await getUser(req)
  if (req.method === 'POST' && m && !m[1]) {                               // upload
    if (!user) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'Unauthorized' })
    const [bucket, name] = [m[2], decodeURIComponent(m[3])]
    const { rows: b } = await db.query('select * from storage.buckets where id = $1', [bucket])
    if (!b[0]) return send(res, 404, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
    const raw = await readBody(req)
    const form = await new Request('http://x/', { method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body: raw }).formData()
    const file = [...form.values()].find((v) => typeof v !== 'string')
    if (!file) return send(res, 400, { statusCode: '400', error: 'Invalid', message: 'No file in request' })
    if (b[0].file_size_limit && file.size > b[0].file_size_limit) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' })
    if (b[0].allowed_mime_types && !b[0].allowed_mime_types.includes(file.type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${file.type} is not supported` })
    const client = await db.connect()
    try {                                                                  // authorise through the REAL RLS policy
      await client.query('begin')
      await client.query("select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)", [JSON.stringify({ sub: user.id, role: 'authenticated' })])
      await client.query('insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)', [bucket, name, user.id])
      await client.query('commit')
    } catch (e) {
      await client.query('rollback').catch(() => {})
      return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
    } finally { client.release() }
    const dest = path.join(STORE, bucket, name); fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()))
    return send(res, 200, { Id: crypto.randomUUID(), Key: `${bucket}/${name}` })
  }
  if (req.method === 'DELETE' && user) {
    const bucket = rest.split('/')[1]; const { prefixes = [] } = JSON.parse((await readBody(req)).toString() || '{}')
    for (const p of prefixes) if (p.split('/')[0] === user.id) fs.rmSync(path.join(STORE, bucket, p), { force: true })
    return send(res, 200, [])
  }
  return send(res, 404, { error: 'not_found', message: `Unsupported storage route ${req.method} ${rest}` })
}
const mimeOf = (f) => ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f).toLowerCase()] ?? 'application/octet-stream')

async function proxy(req, res, target, pathAndQuery) {
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req)
  const headers = { ...req.headers }; delete headers.host; delete headers['content-length']
  delete headers.origin
  try {
    const r = await fetch(target + pathAndQuery, { method: req.method, headers, body, redirect: 'manual' })
    const out = {}; r.headers.forEach((v, k) => { if (!['content-encoding', 'transfer-encoding', 'content-length', 'connection', 'access-control-allow-origin', 'access-control-allow-headers', 'access-control-allow-methods', 'access-control-expose-headers'].includes(k)) out[k] = v })
    send(res, r.status, Buffer.from(await r.arrayBuffer()), out)
  } catch (e) { send(res, 502, { error: 'upstream_unavailable', message: String(e.message) }) }
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return send(res, 204)
    const url = new URL(req.url, 'http://localhost')
    const p = url.pathname
    if (p.startsWith('/auth/v1/')) return await auth(req, res, url, p.slice('/auth/v1/'.length))
    if (p.startsWith('/rest/v1/')) return await proxy(req, res, REST, p.slice('/rest/v1'.length) + url.search)
    if (p.startsWith('/storage/v1/')) return await storage(req, res, url, p.slice('/storage/v1/'.length))
    if (p.startsWith('/functions/v1/')) {
      const name = p.split('/')[3]; const port = FUNCTIONS[name]
      if (!port) return send(res, 404, { error: 'function not found' })
      return await proxy(req, res, `http://127.0.0.1:${port}`, '/')
    }
    if (p === '/health') return send(res, 200, { ok: true })
    send(res, 404, { error: 'not_found', path: p })
  } catch (e) { console.error(e); send(res, 500, { error: 'gateway_error', message: String(e.message) }) }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`local supabase gateway on http://127.0.0.1:${PORT}`)
  console.log(`ANON_KEY=${ANON_KEY}`)
  console.log(`SERVICE_KEY=${SERVICE_KEY}`)
})
