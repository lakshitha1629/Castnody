import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { usePoll, type Stream } from './api'
import { ago, bitrate, plural } from './format'
import { Icon } from './icons'
import { Snapshot } from './Player'
import { StreamForm } from './StreamForm'
import { Card, Dialog, StatusLabel } from './ui'

function lastActive(s: Stream): string {
  if (s.status === 'live') return 'Now'
  return s.lastActiveAt ? ago(s.lastActiveAt) : 'Never'
}

function detail(s: Stream): string {
  if (s.status === 'live') {
    const viewers = plural(s.viewers, 'viewer')
    return s.bitrateKbps === null ? viewers : `${viewers}, ${bitrate(s.bitrateKbps)} in`
  }
  if (s.status === 'error') return s.error ?? ''
  return s.lastActiveAt ? `Last active ${ago(s.lastActiveAt)}` : 'Never been live'
}

function Table({ streams }: { streams: Stream[] }) {
  return (
    <div className="table-shell">
      <table>
        <thead>
          <tr><th>Stream</th><th>Status</th><th>Viewers</th><th>Input</th><th>Playback</th><th>Last active</th></tr>
        </thead>
        <tbody>
          {streams.map((s) => (
            <tr key={s.id}>
              <td>
                <div className="stream-cell">
                  <div className="thumb">{s.status === 'live' ? <Snapshot stream={s} /> : <Icon name="streams" />}</div>
                  <div>
                    <Link href={`/streams/${s.id}`} className="row-link">{s.name}</Link>
                    <span>{s.status === 'error' ? s.error : s.slug}</span>
                  </div>
                </div>
              </td>
              <td><StatusLabel status={s.status} /></td>
              <td>{s.viewers.toLocaleString()}</td>
              <td>{s.bitrateKbps === null ? '-' : bitrate(s.bitrateKbps)}</td>
              <td>{s.access === 'public' ? 'Public' : 'Signed links'}</td>
              <td>{lastActive(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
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
  const [search, setSearch] = useState('')
  const [view, setView] = useState(() => (localStorage.getItem('streams-view') === 'grid' ? 'grid' : 'table'))
  const [, navigate] = useLocation()

  const live = streams?.filter((s) => s.status === 'live') ?? []
  const viewers = live.reduce((n, s) => n + s.viewers, 0)
  const wanted = search.trim().toLowerCase()
  const shown = streams?.filter((s) => `${s.name} ${s.slug}`.toLowerCase().includes(wanted)) ?? []
  const other = view === 'grid' ? 'table' : 'grid'

  function switchView() {
    localStorage.setItem('streams-view', other)
    setView(other)
  }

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
          <button className="primary" onClick={() => setCreating(true)}><Icon name="plus" />New stream</button>
        )}
      </header>

      {error && <p className="banner" role="alert">{error.message}. <button onClick={refresh}>Try again</button></p>}

      {streams?.length === 0 && (
        <Card>
          <div className="empty">
            <span className="tile"><Icon name="streams" /></span>
            <h2>Set up your first stream</h2>
            <p>Give it a name and you get an RTMP address and key for your encoder, plus a playback URL for your player.</p>
            <button className="primary" onClick={() => setCreating(true)}><Icon name="plus" />New stream</button>
          </div>
        </Card>
      )}

      {streams && streams.length > 0 && <>
        <div className="toolbar">
          <input type="search" placeholder="Search streams" aria-label="Search streams"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="icon-button" onClick={switchView} title={`Show as ${other}`} aria-label={`Show as ${other}`}>
            <Icon name={other === 'grid' ? 'grid' : 'activity'} />
          </button>
        </div>
        {shown.length === 0 && <p className="note">Nothing matches "{search}".</p>}
        {shown.length > 0 && (view === 'table'
          ? <Table streams={shown} />
          : <div className="wall">{shown.map((s) => <Monitor key={s.id} stream={s} />)}</div>)}
      </>}

      {creating && (
        <Dialog title="New stream" onClose={() => setCreating(false)}>
          <StreamForm onCancel={() => setCreating(false)} onSaved={(s) => navigate(`/streams/${s.id}`)} />
        </Dialog>
      )}
    </main>
  )
}
