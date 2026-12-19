import { query } from './db.ts'

export const ranges = {
  '1h': { span: '1 hour', step: '1 minute' },
  '24h': { span: '24 hours', step: '15 minutes' },
  '7d': { span: '7 days', step: '2 hours' },
  '30d': { span: '30 days', step: '6 hours' },
} as const

export type Range = keyof typeof ranges
type MetricPoint = { at: Date; ingress: number; egress: number; viewers: number; live_seconds: number }

// Viewers are summed across streams per minute before taking the peak, so the
// overall figure is a concurrent peak and not a sum of separate peaks.
export function metrics(range: Range, streamId: string | null): Promise<MetricPoint[]> {
  const { span, step } = ranges[range]
  return query<MetricPoint>(`
    with per_minute as (
      select minute, sum(ingress_bytes) as ingress, sum(egress_bytes) as egress,
        sum(peak_viewers) as viewers, sum(live_seconds) as live_seconds
      from stream_metrics
      where minute > now() - $1::interval and ($3::uuid is null or stream_id = $3)
      group by minute
    ), buckets as (
      select generate_series(
        date_bin($2::interval, now() - $1::interval, 'epoch') + $2::interval, now(), $2::interval) as at
    )
    select b.at, coalesce(sum(ingress), 0)::bigint as ingress, coalesce(sum(egress), 0)::bigint as egress,
      coalesce(max(viewers), 0)::int as viewers, coalesce(sum(live_seconds), 0)::int as live_seconds
    from buckets b left join per_minute p on date_bin($2::interval, p.minute, 'epoch') = b.at
    group by b.at order by b.at`, [span, step, streamId])
}

export async function sessionTotals(range: Range, streamId: string | null) {
  const [row] = await query<{ sessions: number; avg_seconds: number }>(`
    select count(*)::int as sessions,
      coalesce(avg(extract(epoch from last_seen_at - started_at)), 0)::int as avg_seconds
    from playback_sessions
    where started_at > now() - $1::interval and ($2::uuid is null or stream_id = $2)`,
  [ranges[range].span, streamId])
  return { sessions: row!.sessions, avgSeconds: row!.avg_seconds }
}
