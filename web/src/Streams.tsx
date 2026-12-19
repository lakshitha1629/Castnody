import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { usePoll, type Stream } from './api'
import { ago, bitrate, plural } from './format'
import { Snapshot } from './Player'
import { StreamForm } from './StreamForm'
import { Dialog, StatusLabel } from './ui'

function detail(s: Stream): string {
  if (s.status === 'live') {
    const viewers = plural(s.viewers, 'viewer')
    return s.bitrateKbps === null ? viewers : `${viewers}, ${bitrate(s.bitrateKbps)} in`
  }
  if (s.status === 'error') return s.error ?? ''
  if (s.lastActiveAt) return `Last active ${ago(s.lastActiveAt)}`
  return 'Never been live'
}

function Monitor({ stream }: { stream: Stream }) {
  return (
    <Link href={`/streams/${stream.id}`} className={`monitor monitor-${stream.status}`}>
      <div className="screen">
        {stream.status === 'live' ? <Snapshot stream={stream} /> : <StatusLabel status={stream.status} />}
      </div>
      <div className="monitor-strip">
        <strong>{stream.name}</strong>
        {stream.status === 'live' && <StatusLabel status="live" />}
        <span>{detail(stream)}</span>
      </div>
    </Link>
  )
}

export function Streams() {
  const { data: streams, error, refresh } = usePoll<Stream[]>('/streams')
  const [creating, setCreating] = useState(false)
  const [, navigate] = useLocation()

  const live = streams?.filter((s) => s.status === 'live') ?? []
  const viewers = live.reduce((n, s) => n + s.viewers, 0)

  return (
    <main>
      <header className="page-head">
        <div>
          <h1>Streams</h1>
          {streams && streams.length > 0 && (
            <p>{live.length} of {streams.length} live, {plural(viewers, 'viewer')} right now</p>
          )}
        </div>
        {streams && streams.length > 0 && (
          <button className="primary" onClick={() => setCreating(true)}>New stream</button>
        )}
      </header>

      {error && <p className="banner" role="alert">{error.message}. <button onClick={refresh}>Try again</button></p>}

      {streams?.length === 0 && (
        <section className="empty">
          <h2>Set up your first stream</h2>
          <p>Give it a name and you get an RTMP address and key for OBS, plus a playback URL for your player.</p>
          <button className="primary" onClick={() => setCreating(true)}>New stream</button>
        </section>
      )}

      <div className="wall">{streams?.map((s) => <Monitor key={s.id} stream={s} />)}</div>

      {creating && (
        <Dialog title="New stream" onClose={() => setCreating(false)}>
          <StreamForm onCancel={() => setCreating(false)} onSaved={(s) => navigate(`/streams/${s.id}`)} />
        </Dialog>
      )}
    </main>
  )
}
