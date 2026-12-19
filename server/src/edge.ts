// Serves HLS to viewers: checks access, counts sessions and bytes, and keeps
// recent segments in memory so the engine sees one request per segment.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { setTimeout } from 'node:timers/promises'
import { config } from './config.ts'
import { pool, query } from './db.ts'
import { fetchHls } from './engine.ts'
import { addParams } from './playlist.ts'
import { checkPlaybackToken, newSessionId, validSessionId } from './secrets.ts'
import type { StreamRow } from './streams.ts'

type Stream = Pick<StreamRow, 'id' | 'slug' | 'access' | 'enabled' | 'max_viewers' | 'token_version'>
type Session = {
  streamId: string
  startedAt: number
  lastSeen: number
  /** has fetched at least one segment, so it counts as a viewer */
  watched: boolean
  unsavedBytes: number
  dirty: boolean
}
type File = { status: number; body: Buffer }

const STREAM_TTL = 2_000
// How long viewers can keep watching while the database is down
const STREAM_STALE = 600_000
const DB_RETRY = 5_000
const DB_PATIENCE = 1_000
const PLAYLIST_TTL = 500
const SEGMENT_TTL = 30_000
const CACHE_LIMIT = 256 * 2 ** 20
const windowMs = config.viewerWindowSeconds * 1000

const streams = new Map<string, { until: number; stream: Promise<Stream | undefined> }>()
const sessions = new Map<string, Session>()
const egress = new Map<string, number>()
const files = new Map<string, { until: number; size: number; response: Promise<File> }>()
let cachedBytes = 0

function findStream(slug: string): Promise<Stream | undefined> {
  const known = streams.get(slug)
  if (known && known.until > Date.now()) return known.stream

  let stream = query<Stream>(
    'select id, slug, access, enabled, max_viewers, token_version from streams where slug = $1', [slug],
  ).then((rows) => rows[0])
  if (known) {
    // Players stall if the database is down and we wait for it, so use what we had.
    const fallback = () => {
      entry.until = Date.now() + DB_RETRY
      return known.stream
    }
    stream = Promise.race([stream.catch(fallback), setTimeout(DB_PATIENCE).then(() => known.stream)])
  } else {
    stream.catch(() => streams.delete(slug))
  }
  const entry = { until: Date.now() + STREAM_TTL, stream }
  streams.set(slug, entry)
  return stream
}

function forget(key: string): void {
  cachedBytes -= files.get(key)?.size ?? 0
  files.delete(key)
}

function getFile(slug: string, name: string): Promise<File> {
  const key = `${slug}/${name}`
  const hit = files.get(key)
  if (hit && hit.until > Date.now()) return hit.response
  if (hit) forget(key)

  const response = fetchHls(slug, name)
    .then(async (res) => ({ status: res.status, body: Buffer.from(await res.arrayBuffer()) }))
  const ttl = name.endsWith('.m3u8') ? PLAYLIST_TTL : SEGMENT_TTL
  const entry = { until: Date.now() + ttl, size: 0, response }
  files.set(key, entry)
  response.then(({ status, body }) => {
    if (files.get(key) !== entry) return
    if (status !== 200) {
      forget(key)
      return
    }
    entry.size = body.length
    cachedBytes += body.length
    for (const oldest of files.keys()) {
      if (cachedBytes <= CACHE_LIMIT) break
      forget(oldest)
    }
  }, () => {
    if (files.get(key) === entry) forget(key)
  })
  return response
}

function activeSessions(streamId: string): number {
  const since = Date.now() - windowMs
  let count = 0
  for (const s of sessions.values()) if (s.streamId === streamId && s.lastSeen > since) count++
  return count
}

function allowOrigin(req: IncomingMessage, res: ServerResponse): void {
  if (config.playerOrigins.includes('*')) {
    res.setHeader('access-control-allow-origin', '*')
    return
  }
  res.setHeader('vary', 'origin')
  const { origin } = req.headers
  if (origin && config.playerOrigins.includes(origin)) res.setHeader('access-control-allow-origin', origin)
}

function contentType(name: string): string {
  if (name.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl'
  if (name.endsWith('.ts')) return 'video/mp2t'
  return 'video/mp4'
}

function fail(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end(message + '\n')
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  allowOrigin(req, res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-methods': 'GET, HEAD', 'access-control-allow-headers': 'range' }).end()
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed')

  const url = new URL(req.url ?? '/', 'http://edge')
  const [, slug, name] = url.pathname.match(/^\/hls\/([a-z0-9-]+)\/([\w-]+\.(?:m3u8|ts|mp4))$/) ?? []
  if (!slug || !name) return fail(res, 404, 'Not found')

  const stream = await findStream(slug)
  if (!stream?.enabled) return fail(res, 404, 'Stream not found')

  const token = url.searchParams.get('token')
  const grant = token ? checkPlaybackToken(token, stream.id, stream.token_version) : null
  if (stream.access === 'protected' && !grant) return fail(res, 403, 'Playback link is missing, expired or revoked')

  const isPlaylist = name.endsWith('.m3u8')
  const params: Record<string, string> = grant && token ? { token } : {}
  let session: Session | undefined

  if (!grant?.preview) {
    let sid = url.searchParams.get('sid') ?? ''
    if (!validSessionId(sid, stream.id)) {
      if (!isPlaylist) return fail(res, 403, 'Open the playlist first')
      sid = newSessionId(stream.id)
    }
    session = sessions.get(sid)
    if (!session) {
      if (stream.max_viewers !== null && activeSessions(stream.id) >= stream.max_viewers) {
        return fail(res, 503, 'Viewer limit reached')
      }
      const now = Date.now()
      session = { streamId: stream.id, startedAt: now, lastSeen: now, watched: false, unsavedBytes: 0, dirty: false }
      sessions.set(sid, session)
    }
    session.lastSeen = Date.now()
    params.sid = sid
  }

  const file = await getFile(slug, name)
  if (file.status !== 200) return fail(res, file.status === 404 ? 404 : 502, 'Stream is not live')
  const body = isPlaylist ? Buffer.from(addParams(file.body.toString(), params)) : file.body

  // Measure what went down the socket, so an aborted download counts only what was sent.
  const { socket } = req
  const before = socket.bytesWritten
  res.on('close', () => {
    const sent = socket.bytesWritten - before
    egress.set(stream.id, (egress.get(stream.id) ?? 0) + sent)
    if (!session) return
    session.unsavedBytes += sent
    session.dirty = true
    if (!isPlaylist) session.watched = true
  })
  res.writeHead(200, {
    'content-type': contentType(name),
    'content-length': body.length,
    'cache-control': isPlaylist ? 'no-store' : 'private, max-age=60',
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

async function saveEgress(): Promise<void> {
  const totals = [...egress]
  if (totals.length === 0) return
  await query(`
    insert into stream_metrics (stream_id, minute, egress_bytes)
    select id, date_trunc('minute', now()), sent from unnest($1::uuid[], $2::bigint[]) as t(id, sent)
    join streams using (id)
    on conflict (stream_id, minute) do update
      set egress_bytes = stream_metrics.egress_bytes + excluded.egress_bytes`,
  [totals.map(([id]) => id), totals.map(([, bytes]) => bytes)])
  for (const [id, saved] of totals) {
    const left = egress.get(id)! - saved
    if (left > 0) egress.set(id, left)
    else egress.delete(id)
  }
}

async function saveSessions(): Promise<void> {
  const changed = [...sessions]
    .filter(([, s]) => s.watched && s.dirty)
    .map(([id, session]) => ({ id, session, bytes: session.unsavedBytes }))
  if (changed.length === 0) return
  await query(`
    insert into playback_sessions (id, stream_id, started_at, last_seen_at, bytes)
    select t.id, t.stream_id, to_timestamp(t.started), to_timestamp(t.seen), t.bytes
    from unnest($1::text[], $2::uuid[], $3::float8[], $4::float8[], $5::bigint[])
      as t(id, stream_id, started, seen, bytes)
    join streams on streams.id = t.stream_id
    on conflict (id) do update
      set last_seen_at = excluded.last_seen_at, bytes = playback_sessions.bytes + excluded.bytes`,
  [changed.map((c) => c.id), changed.map((c) => c.session.streamId),
    changed.map((c) => c.session.startedAt / 1000), changed.map((c) => c.session.lastSeen / 1000),
    changed.map((c) => c.bytes)])
  for (const { session, bytes } of changed) {
    session.unsavedBytes -= bytes
    session.dirty = session.unsavedBytes > 0
  }
}

function dropExpired(): void {
  const now = Date.now()
  for (const [id, s] of sessions) if (s.lastSeen < now - windowMs && !(s.watched && s.dirty)) sessions.delete(id)
  for (const [slug, s] of streams) if (s.until < now - STREAM_STALE) streams.delete(slug)
  for (const [key, f] of files) if (f.until < now) forget(key)
}

async function save(): Promise<void> {
  try {
    await saveEgress()
    await saveSessions()
  } catch (err) {
    // Counters stay in memory and go out with the next save.
    console.error('could not save playback metrics:', (err as Error).message)
  }
  dropExpired()
}

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.end('ok')
    return
  }
  handle(req, res).catch((err) => {
    console.error('playback request failed:', err.message)
    if (res.headersSent) res.destroy()
    else fail(res, 502, 'Stream is unavailable')
  })
})
server.listen(3001, '0.0.0.0')

let saving = Promise.resolve()
const timer = setInterval(() => { saving = saving.then(save) }, 5_000)

process.on('SIGTERM', async () => {
  clearInterval(timer)
  server.close()
  await saving
  await save()
  await pool.end()
  process.exit(0)
})
