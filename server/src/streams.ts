import { z } from 'zod'
import { config } from './config.ts'
import { query } from './db.ts'
import { enginePath } from './engine.ts'
import { isIpOrRange } from './ip.ts'
import { decrypt } from './secrets.ts'

export type StreamRow = {
  id: string
  name: string
  slug: string
  access: 'public' | 'protected'
  enabled: boolean
  max_bitrate_kbps: number | null
  max_viewers: number | null
  allowed_ips: string[]
  key_enc: string
  token_version: number
  created_at: Date
  status: 'ready' | 'publishing' | 'live' | 'offline' | 'error'
  error: string | null
  live_since: Date | null
  last_active_at: Date | null
  last_segment_at: Date | null
  bitrate_kbps: number | null
  video: string | null
  audio: string | null
  width: number | null
  height: number | null
}

const limit = z.number().int().positive().max(1_000_000).nullable()

const settings = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  access: z.enum(['public', 'protected']),
  maxBitrateKbps: limit,
  maxViewers: limit,
  allowedIps: z.array(z.string().trim().refine(isIpOrRange, 'Not a valid IP address or CIDR range')).max(50),
})

export const newStream = settings.partial().required({ name: true }).extend({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/,
    'Use lowercase letters, numbers and hyphens (50 characters at most)'),
})

export const streamUpdate = settings.partial()

export const viewersNow = `
  select stream_id, count(*)::int as viewers from playback_sessions
  where last_seen_at > now() - make_interval(secs => ${config.viewerWindowSeconds})
  group by stream_id`

export async function listStreams(id?: string) {
  const rows = await query<StreamRow & { viewers: number; egress_24h: number }>(`
    select s.*, coalesce(v.viewers, 0) as viewers,
      (select coalesce(sum(egress_bytes), 0)::bigint from stream_metrics m
       where m.stream_id = s.id and m.minute > now() - interval '24 hours') as egress_24h
    from streams s left join (${viewersNow}) v on v.stream_id = s.id
    where $1::uuid is null or s.id = $1
    order by s.created_at`, [id ?? null])
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    access: s.access,
    maxBitrateKbps: s.max_bitrate_kbps,
    maxViewers: s.max_viewers,
    allowedIps: s.allowed_ips,
    createdAt: s.created_at,
    status: s.enabled ? s.status : 'stopped',
    error: s.enabled ? s.error : null,
    liveSince: s.live_since,
    lastActiveAt: s.last_active_at,
    lastSegmentAt: s.last_segment_at,
    bitrateKbps: s.bitrate_kbps,
    video: s.video,
    audio: s.audio,
    width: s.width,
    height: s.height,
    viewers: s.enabled ? s.viewers : 0,
    egress24h: s.egress_24h,
    rtmpServer: config.rtmpUrl,
    maskedKey: `${s.slug}?key=••••••••`,
    playbackUrl: `${config.playbackUrl}/hls/${s.slug}/index.m3u8`,
  }))
}

/** What goes in the encoder's "stream key" field. */
export const encoderKey = (s: Pick<StreamRow, 'slug' | 'key_enc'>) => `${s.slug}?key=${decrypt(s.key_enc)}`

export function slugFromPath(path: string): string | null {
  const prefix = enginePath('')
  return path.startsWith(prefix) ? path.slice(prefix.length) : null
}
