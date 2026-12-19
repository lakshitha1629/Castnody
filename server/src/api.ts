import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyRequest } from 'fastify'
import { z, ZodError } from 'zod'
import { config } from './config.ts'
import { logEvent, migrate, pool, query } from './db.ts'
import { kickPublisher } from './engine.ts'
import { ipAllowed } from './ip.ts'
import { metrics, ranges, sessionTotals, type Range } from './metrics.ts'
import {
  checkPassword, decrypt, encrypt, hashPassword, playbackToken, randomSecret, safeEqual, sha256,
} from './secrets.ts'
import { encoderKey, listStreams, newStream, slugFromPath, streamUpdate, type StreamRow } from './streams.ts'

declare module 'fastify' {
  interface FastifyRequest { email: string }
}

const COOKIE = 'castnody'
const LOGIN_DAYS = 7
const secureCookie = config.publicUrl.startsWith('https:')

class HttpError extends Error {
  statusCode: number
  constructor(statusCode: number, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}

const app = Fastify({ logger: { level: 'warn' }, trustProxy: true, bodyLimit: 64 * 1024 })
await app.register(cookie)
await app.register(rateLimit, { global: false })
app.decorateRequest('email', '')

app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
  if (err instanceof ZodError) {
    const issue = err.issues[0]
    return reply.code(400).send({ error: issue?.message ?? 'Invalid request', field: issue?.path[0] })
  }
  const status = err.statusCode ?? 500
  if (status >= 500) req.log.error(err)
  return reply.code(status).send({ error: status >= 500 ? 'Something went wrong on the server' : err.message })
})

// MediaMTX asks here before anyone publishes or reads. The proxy does not route
// /internal, so this is only reachable from inside the Compose network.
const engineRequest = z.object({
  action: z.string(),
  path: z.string(),
  protocol: z.string(),
  ip: z.string(),
  query: z.string().default(''),
})
const lastRejection = new Map<string, number>()

app.post('/internal/engine-auth', async (req, reply) => {
  const { action, path, protocol, ip, query: search } = engineRequest.parse(req.body)
  // The HLS port is private to the edge. Reading over RTMP would skip playback tokens.
  if (action === 'read') return reply.code(protocol === 'hls' ? 204 : 401).send()
  if (action !== 'publish') return reply.code(401).send()

  const [stream] = await query<StreamRow>('select * from streams where slug = $1', [slugFromPath(path)])
  if (!stream) return reply.code(401).send()

  const key = new URLSearchParams(search).get('key') ?? ''
  let reason: string | undefined
  if (!safeEqual(key, decrypt(stream.key_enc))) reason = 'wrong stream key'
  else if (!stream.enabled) reason = 'stream is stopped'
  else if (!ipAllowed(ip, stream.allowed_ips)) reason = 'address not on the allowlist'
  if (!reason) return reply.code(204).send()

  // Encoders retry every few seconds, so log at most one rejection a minute.
  if (Date.now() - (lastRejection.get(stream.id) ?? 0) > 60_000) {
    lastRejection.set(stream.id, Date.now())
    await logEvent(stream.id, 'warn', `Rejected publisher from ${ip}: ${reason}`)
  }
  return reply.code(401).send()
})

app.get('/api/health', async () => {
  await query('select 1')
  return { ok: true }
})

const credentials = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) })
const unusedHash = await hashPassword(randomSecret())

app.post('/api/login', { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } }, async (req, reply) => {
  const { email, password } = credentials.parse(req.body)
  const [user] = await query<{ id: string; password_hash: string }>(
    'select id, password_hash from users where email = $1', [email])
  // Hash even when the user doesn't exist so response time gives nothing away.
  const ok = await checkPassword(password, user?.password_hash ?? unusedHash)
  if (!user || !ok) throw new HttpError(401, 'Wrong email or password')

  const token = randomSecret(32)
  await query('insert into logins values ($1, $2, now() + make_interval(days => $3))',
    [sha256(token), user.id, LOGIN_DAYS])
  await logEvent(null, 'info', 'Signed in', email)
  reply.setCookie(COOKIE, token, {
    path: '/api', httpOnly: true, sameSite: 'strict', secure: secureCookie, maxAge: LOGIN_DAYS * 86400,
  })
  return { email }
})

await app.register(async (admin) => {
  admin.addHook('onRequest', async (req) => {
    const token = req.cookies[COOKIE]
    const [user] = token
      ? await query<{ email: string }>(`select email from logins join users on users.id = user_id
          where token_hash = $1 and expires_at > now()`, [sha256(token)])
      : []
    if (!user) throw new HttpError(401, 'Sign in to continue')
    req.email = user.email
  })

  async function load(req: FastifyRequest): Promise<StreamRow> {
    const params = z.object({ id: z.uuid() }).safeParse(req.params)
    const [stream] = params.success
      ? await query<StreamRow>('select * from streams where id = $1', [params.data.id])
      : []
    if (!stream) throw new HttpError(404, 'Stream not found')
    return stream
  }
  const view = async (id: string) => (await listStreams(id))[0]

  admin.get('/me', async (req) => ({ email: req.email }))

  admin.post('/logout', async (req, reply) => {
    await query('delete from logins where token_hash = $1', [sha256(req.cookies[COOKIE]!)])
    return reply.clearCookie(COOKIE, { path: '/api' }).code(204).send()
  })

  admin.get('/streams', () => listStreams())

  admin.post('/streams', async (req, reply) => {
    const s = newStream.parse(req.body)
    const [row] = await query<{ id: string }>(`
      insert into streams (name, slug, access, max_bitrate_kbps, max_viewers, allowed_ips, key_enc)
      values ($1, $2, $3, $4, $5, $6, $7) on conflict (slug) do nothing returning id`,
    [s.name, s.slug, s.access ?? 'public', s.maxBitrateKbps ?? null, s.maxViewers ?? null,
      s.allowedIps ?? [], encrypt(randomSecret())])
    if (!row) return reply.code(409).send({ error: 'Another stream already uses this slug', field: 'slug' })
    await logEvent(row.id, 'info', 'Stream created', req.email)
    return reply.code(201).send(await view(row.id))
  })

  admin.get('/streams/:id', async (req) => view((await load(req)).id))

  admin.patch('/streams/:id', async (req) => {
    const stream = await load(req)
    const s = streamUpdate.parse(req.body)
    await query(`update streams set name = $2, access = $3, max_bitrate_kbps = $4, max_viewers = $5, allowed_ips = $6
      where id = $1`,
    [stream.id, s.name ?? stream.name, s.access ?? stream.access,
      s.maxBitrateKbps === undefined ? stream.max_bitrate_kbps : s.maxBitrateKbps,
      s.maxViewers === undefined ? stream.max_viewers : s.maxViewers,
      s.allowedIps ?? stream.allowed_ips])
    await logEvent(stream.id, 'info', 'Settings changed', req.email)
    return view(stream.id)
  })

  admin.delete('/streams/:id', async (req, reply) => {
    const stream = await load(req)
    // Row first: once it is gone the encoder can't get back in after the kick.
    await query('delete from streams where id = $1', [stream.id])
    await logEvent(null, 'warn', `Deleted stream ${stream.name} (${stream.slug})`, req.email)
    await kickPublisher(stream.slug)
    return reply.code(204).send()
  })

  admin.post('/streams/:id/start', async (req) => {
    const stream = await load(req)
    if (!stream.enabled) {
      await query("update streams set enabled = true, status = 'ready', error = null where id = $1", [stream.id])
      await logEvent(stream.id, 'info', 'Stream started', req.email)
    }
    return view(stream.id)
  })

  admin.post('/streams/:id/stop', async (req) => {
    const stream = await load(req)
    if (stream.enabled) {
      await query('update streams set enabled = false where id = $1', [stream.id])
      await logEvent(stream.id, 'info', 'Stream stopped', req.email)
      await kickPublisher(stream.slug)
    }
    return view(stream.id)
  })

  admin.post('/streams/:id/restart', async (req) => {
    const stream = await load(req)
    if (!stream.enabled) throw new HttpError(409, 'Start the stream first')
    await logEvent(stream.id, 'info', 'Stream restarted', req.email)
    await kickPublisher(stream.slug)
    return view(stream.id)
  })

  admin.get('/streams/:id/key', async (req, reply) => {
    const stream = await load(req)
    await logEvent(stream.id, 'info', 'Stream key viewed', req.email)
    reply.header('cache-control', 'no-store')
    return { key: encoderKey(stream) }
  })

  admin.post('/streams/:id/rotate-key', async (req, reply) => {
    const stream = await load(req)
    const key_enc = encrypt(randomSecret())
    await query('update streams set key_enc = $2 where id = $1', [stream.id, key_enc])
    await logEvent(stream.id, 'warn', 'Stream key replaced', req.email)
    await kickPublisher(stream.slug)
    reply.header('cache-control', 'no-store')
    return { key: encoderKey({ slug: stream.slug, key_enc }) }
  })

  const tokenRequest = z.object({
    minutes: z.number().int().min(1).max(60 * 24 * 30).default(60),
    preview: z.boolean().default(false),
  })
  admin.post('/streams/:id/playback-token', async (req) => {
    const stream = await load(req)
    const { minutes, preview } = tokenRequest.parse(req.body ?? {})
    const expires = Math.floor(Date.now() / 1000) + minutes * 60
    const token = playbackToken(stream.id, stream.token_version, expires, preview)
    if (!preview) await logEvent(stream.id, 'info', `Playback link created, valid for ${minutes} min`, req.email)
    return {
      token,
      expiresAt: new Date(expires * 1000),
      url: `${config.playbackUrl}/hls/${stream.slug}/index.m3u8?token=${token}`,
    }
  })

  admin.post('/streams/:id/revoke-tokens', async (req, reply) => {
    const stream = await load(req)
    await query('update streams set token_version = token_version + 1 where id = $1', [stream.id])
    await logEvent(stream.id, 'warn', 'All playback links revoked', req.email)
    return reply.code(204).send()
  })

  const eventSearch = z.object({ q: z.string().max(100).default(''), stream: z.uuid().optional() })
  admin.get('/events', async (req) => {
    const { q, stream } = eventSearch.parse(req.query)
    return query(`
      select e.id, e.level, e.message, e.actor, e.at, s.name as stream from events e
      left join streams s on s.id = e.stream_id
      where ($1::uuid is null or e.stream_id = $1) and strpos(lower(e.message), lower($2)) > 0
      order by e.id desc limit 200`, [stream ?? null, q])
  })

  const metricSearch = z.object({
    range: z.enum(Object.keys(ranges) as [Range, ...Range[]]).default('24h'),
    stream: z.uuid().optional(),
  })
  admin.get('/metrics', async (req) => {
    const { range, stream = null } = metricSearch.parse(req.query)
    const [points, sessions] = await Promise.all([metrics(range, stream), sessionTotals(range, stream)])
    return { points, ...sessions }
  })

  admin.get('/metrics.csv', async (req, reply) => {
    const { range, stream = null } = metricSearch.parse(req.query)
    const rows = (await metrics(range, stream)).map((p) =>
      [p.at.toISOString(), p.ingress, p.egress, p.viewers, p.live_seconds].join(','))
    return reply
      .type('text/csv')
      .header('content-disposition', `attachment; filename="castnody-${range}.csv"`)
      .send(['time,ingress_bytes,egress_bytes,peak_viewers_estimated,live_seconds', ...rows].join('\n') + '\n')
  })

  admin.get('/host', async () => {
    const [latest] = await query(`
      select at, cpu_percent as cpu, load1, mem_used as "memUsed", mem_total as "memTotal",
        disk_used as "diskUsed", disk_total as "diskTotal"
      from host_metrics order by at desc limit 1`)
    return { latest: latest ?? null }
  })
}, { prefix: '/api' })

async function createFirstAdmin(): Promise<void> {
  const [existing] = await query('select 1 from users limit 1')
  if (existing) return
  if (!config.adminEmail || !config.adminPassword) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD for the first start')
  }
  await query('insert into users (email, password_hash) values ($1, $2)',
    [config.adminEmail.trim().toLowerCase(), await hashPassword(config.adminPassword)])
}

await migrate()
await createFirstAdmin()
await app.listen({ host: '0.0.0.0', port: 3000 })

process.on('SIGTERM', async () => {
  await app.close()
  await pool.end()
})
