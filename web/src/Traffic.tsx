import { useState } from 'react'
import { usePoll, type Host, type Metrics } from './api'
import { Chart } from './Chart'
import { bitrate, bytes, duration } from './format'
import { RangePicker } from './ui'

const ranges = [['1h', 'Hour'], ['24h', 'Day'], ['7d', 'Week'], ['30d', 'Month']] as const
type Range = (typeof ranges)[number][0]

export function TrafficReport({ streamId }: { streamId?: string }) {
  const [range, setRange] = useState<Range>('1h')
  const search = `range=${range}${streamId ? `&stream=${streamId}` : ''}`
  const { data, error } = usePoll<Metrics>(`/metrics?${search}`, 15_000)
  const points = data?.points ?? []
  const withDate = range === '7d' || range === '30d'
  const step = points.length > 1 ? (Date.parse(points[1]!.at) - Date.parse(points[0]!.at)) / 1000 : 60
  const sum = (key: 'ingress' | 'egress' | 'live_seconds') => points.reduce((n, p) => n + p[key], 0)
  const rate = (key: 'ingress' | 'egress') =>
    points.map((p) => ({ at: p.at, value: (p[key] * 8) / 1000 / step }))

  return (
    <section>
      <div className="section-head">
        <h2>Traffic and viewers</h2>
        <a href={`/api/metrics.csv?${search}`} download>Export CSV</a>
        <RangePicker options={ranges} value={range} onChange={setRange} />
      </div>
      {error && <p className="banner" role="alert">{error.message}</p>}
      <dl className="facts">
        <div><dt>Delivered</dt><dd>{bytes(sum('egress'))}</dd></div>
        <div><dt>Received</dt><dd>{bytes(sum('ingress'))}</dd></div>
        <div><dt>Sessions</dt><dd>{(data?.sessions ?? 0).toLocaleString()}</dd></div>
        <div><dt>Average session</dt><dd>{duration(data?.avgSeconds ?? 0)}</dd></div>
        {streamId && <div><dt>Time live</dt><dd>{duration(sum('live_seconds'))}</dd></div>}
      </dl>
      <div className="charts">
        <Chart title="Viewers at once" points={points.map((p) => ({ at: p.at, value: p.viewers }))}
          format={(n) => n.toLocaleString()} floor={4} withDate={withDate} />
        <Chart title="Delivered to viewers" points={rate('egress')} format={bitrate} floor={1000} withDate={withDate} />
        <Chart title="Received from encoders" points={rate('ingress')} format={bitrate} floor={1000} withDate={withDate} />
      </div>
      <p className="note">
        Viewers are estimated from playback sessions that fetched video in the last few seconds. Someone who reloads
        the player counts as a new session.
      </p>
    </section>
  )
}

function Meter({ label, value, text }: { label: string; value: number; text: string }) {
  const percent = Math.min(100, Math.max(0, value))
  return (
    <div className={percent > 90 ? 'meter meter-high' : 'meter'}>
      <span>{label}</span>
      <div role="meter" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}
        aria-valuetext={text}>
        <i style={{ width: `${percent}%` }} />
      </div>
      <span>{text}</span>
    </div>
  )
}

export function Traffic() {
  const host = usePoll<Host>('/host', 15_000).data?.latest
  return (
    <main>
      <header className="page-head"><h1>Traffic</h1></header>
      <TrafficReport />
      <section>
        <div className="section-head"><h2>Server</h2></div>
        {host ? <>
          <Meter label="CPU" value={host.cpu} text={`${Math.round(host.cpu)}%, load ${host.load1.toFixed(2)}`} />
          <Meter label="Memory" value={(100 * host.memUsed) / host.memTotal}
            text={`${bytes(host.memUsed)} of ${bytes(host.memTotal)}`} />
          <Meter label="Disk" value={(100 * host.diskUsed) / host.diskTotal}
            text={`${bytes(host.diskUsed)} of ${bytes(host.diskTotal)}`} />
        </> : <p className="note">The first reading arrives a few seconds after the server starts.</p>}
      </section>
    </main>
  )
}
