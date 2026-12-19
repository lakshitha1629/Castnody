// Polls the media engine, keeps stream status and metrics up to date, and
// disconnects publishers that should not be there.
import { readFile, statfs } from 'node:fs/promises'
import { cpus, loadavg, totalmem } from 'node:os'
import { config } from './config.ts'
import { logEvent, pool, query } from './db.ts'
import { fetchHls, kickPublisher, listPaths, type EnginePath } from './engine.ts'
import { nextStatus, overLimit } from './health.ts'
import { firstUri, lastUri } from './playlist.ts'
import { slugFromPath, viewersNow, type StreamRow } from './streams.ts'
import { eventFor, queueEvent, sendDue } from './webhooks.ts'

type Publisher = {
  source: string
  since: number
  bytes: number
  at: number
  kbps: number[]
  segment?: string
  lastSegmentAt: number | null
}

const TICK = 5_000
const publishers = new Map<string, Publisher>()
let firstTick = true

async function readPlaylist(slug: string, name: string): Promise<string> {
  try {
    const res = await fetchHls(slug, name)
    return res.ok ? await res.text() : ''
  } catch {
    // Not muxed yet, or the engine is restarting. Either way there is no segment.
    return ''
  }
}

async function newestSegment(slug: string): Promise<string | undefined> {
  const variant = firstUri(await readPlaylist(slug, 'index.m3u8'))
  return variant && lastUri(await readPlaylist(slug, variant))
}

async function observe(path: EnginePath, slug: string, now: number): Promise<{ p: Publisher; received: number }> {
  const source = path.source?.id ?? ''
  let p = publishers.get(slug)
  let received: number
  if (p?.source === source) {
    received = Math.max(0, path.inboundBytes - p.bytes)
    p.kbps = [...p.kbps.slice(-2), Math.round((received * 8) / Math.max(1, now - p.at))]
  } else {
    // After a worker restart the bytes so far were already counted by the old process.
    received = firstTick ? 0 : path.inboundBytes
    p = { source, since: now, bytes: 0, at: now, kbps: [], lastSegmentAt: null }
    publishers.set(slug, p)
  }
  p.bytes = path.inboundBytes
  p.at = now
  const segment = await newestSegment(slug)
  if (segment && segment !== p.segment) {
    p.segment = segment
    p.lastSegmentAt = now
  }
  return { p, received }
}

async function updateStream(stream: StreamRow, path: EnginePath | undefined, viewers: number): Promise<void> {
  const now = Date.now()
  const online = path?.online === true && path.source !== null
  if (online && !stream.enabled) {
    await kickPublisher(stream.slug)
    return
  }
  if (!online) publishers.delete(stream.slug)

  const seen = online ? await observe(path, stream.slug, now) : undefined
  const tracks = online ? path.tracks2 : []
  const { status, error } = nextStatus(stream.status, {
    online,
    since: seen?.p.since ?? now,
    lastSegmentAt: seen?.p.lastSegmentAt ?? null,
    codecs: tracks.map((t) => t.codec),
  }, now)

  const video = tracks.find((t) => t.codecProps?.width)
  const audio = tracks.find((t) => t !== video && /audio|opus|mp3/i.test(t.codec))
  const kbps = seen?.p.kbps.at(-1) ?? null

  // Queued before the status is saved: a crash in between repeats the event instead of losing it.
  const event = eventFor(stream.status, status)
  if (event) await queueEvent(event, stream, error)
  await query(`
    update streams set status = $2, error = $3,
      live_since = case when $2 = 'live' then coalesce(live_since, now()) end,
      last_active_at = case when $4 then now() else last_active_at end,
      last_segment_at = coalesce(to_timestamp($5::float8), last_segment_at),
      bitrate_kbps = $6, video = $7, audio = $8, width = $9, height = $10
    where id = $1`,
  [stream.id, status, error, online, seen?.p.lastSegmentAt ? seen.p.lastSegmentAt / 1000 : null, kbps,
    video?.codec ?? null, audio?.codec ?? null, video?.codecProps?.width ?? null, video?.codecProps?.height ?? null])

  if (status !== stream.status && stream.enabled) {
    if (status === 'publishing') await logEvent(stream.id, 'info', 'Encoder connected')
    if (status === 'live') await logEvent(stream.id, 'info', 'Stream is live')
    if (status === 'offline') await logEvent(stream.id, 'warn', 'Encoder disconnected')
    if (status === 'error') await logEvent(stream.id, 'error', error!)
  }

  if (online || viewers > 0) {
    await query(`
      insert into stream_metrics (stream_id, minute, ingress_bytes, peak_viewers, live_seconds)
      values ($1, date_trunc('minute', now()), $2, $3, $4)
      on conflict (stream_id, minute) do update set
        ingress_bytes = stream_metrics.ingress_bytes + excluded.ingress_bytes,
        peak_viewers = greatest(stream_metrics.peak_viewers, excluded.peak_viewers),
        live_seconds = least(60, stream_metrics.live_seconds + excluded.live_seconds)`,
    [stream.id, seen?.received ?? 0, viewers, status === 'live' ? TICK / 1000 : 0])
  }

  if (seen && overLimit(seen.p.kbps, stream.max_bitrate_kbps)) {
    await logEvent(stream.id, 'error',
      `Encoder dropped for sending ${kbps} kbps. The limit is ${stream.max_bitrate_kbps} kbps.`)
    await kickPublisher(stream.slug)
  }
}

async function pollStreams(): Promise<void> {
  const paths = new Map((await listPaths()).map((p) => [slugFromPath(p.name), p]))
  const streams = await query<StreamRow>('select * from streams')
  const viewers = new Map((await query<{ stream_id: string; viewers: number }>(viewersNow))
    .map((v) => [v.stream_id, v.viewers]))

  const updates = await Promise.allSettled(
    streams.map((s) => updateStream(s, paths.get(s.slug), viewers.get(s.id) ?? 0)))
  for (const [i, update] of updates.entries()) {
    if (update.status === 'rejected') console.error(`could not update ${streams[i]!.slug}:`, update.reason.message)
  }

  const known = new Set(streams.map((s) => s.slug))
  for (const slug of paths.keys()) if (slug && !known.has(slug)) await kickPublisher(slug)
  firstTick = false
}

function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.user + times.nice + times.sys + times.idle + times.irq
  }
  return { idle, total }
}

// os.freemem() counts page cache as used, which makes a healthy server look full.
async function memoryUsed(): Promise<number> {
  const available = (await readFile('/proc/meminfo', 'utf8')).match(/MemAvailable:\s+(\d+)/)
  return totalmem() - Number(available?.[1] ?? 0) * 1024
}

const alerting = { cpu: false, disk: false }

async function alertOn(kind: keyof typeof alerting, label: string, percent: number): Promise<void> {
  if (!alerting[kind] && percent > 90) {
    alerting[kind] = true
    await logEvent(null, 'error', `${label} is at ${Math.round(percent)}%`)
  } else if (alerting[kind] && percent < 80) {
    alerting[kind] = false
    await logEvent(null, 'info', `${label} is back to ${Math.round(percent)}%`)
  }
}

let lastCpu = cpuTimes()

async function recordHost(): Promise<void> {
  const cpu = cpuTimes()
  const busy = 100 * (1 - (cpu.idle - lastCpu.idle) / Math.max(1, cpu.total - lastCpu.total))
  lastCpu = cpu
  const disk = await statfs('/')
  const diskTotal = disk.blocks * disk.bsize
  const diskUsed = diskTotal - disk.bavail * disk.bsize
  await query(`insert into host_metrics (cpu_percent, load1, mem_used, mem_total, disk_used, disk_total)
    values ($1, $2, $3, $4, $5, $6)`, [busy, loadavg()[0], await memoryUsed(), totalmem(), diskUsed, diskTotal])
  await alertOn('cpu', 'Server CPU', busy)
  await alertOn('disk', 'Server disk', (100 * diskUsed) / diskTotal)
}

async function cleanUp(): Promise<void> {
  const { metricsRetentionDays, eventsRetentionDays } = config
  await query('delete from stream_metrics where minute < now() - make_interval(days => $1)', [metricsRetentionDays])
  await query('delete from playback_sessions where last_seen_at < now() - make_interval(days => $1)',
    [metricsRetentionDays])
  await query('delete from events where at < now() - make_interval(days => $1)', [eventsRetentionDays])
  await query("delete from webhook_deliveries where status <> 'pending' and created_at < now() - make_interval(days => $1)",
    [eventsRetentionDays])
  await query("delete from host_metrics where at < now() - interval '7 days'")
  await query('delete from logins where expires_at < now()')
}

/** Runs a job on an interval without letting a slow run overlap the next. */
async function every(ms: number, name: string, job: () => Promise<void>): Promise<void> {
  const started = Date.now()
  await job().catch((err) => console.error(`${name} failed:`, err.message))
  setTimeout(() => every(ms, name, job), Math.max(0, ms - (Date.now() - started)))
}

every(TICK, 'stream poll', pollStreams)
every(2_000, 'webhooks', sendDue)
every(15_000, 'host metrics', recordHost)
every(3_600_000, 'cleanup', cleanUp)

process.on('SIGTERM', () => pool.end().finally(() => process.exit(0)))
