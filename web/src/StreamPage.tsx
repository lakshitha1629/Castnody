import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { ActivityLog } from './Activity'
import { api, usePoll, type Stream } from './api'
import { ago, bitrate, bytes, duration } from './format'
import { Player } from './Player'
import { StreamForm } from './StreamForm'
import { TrafficReport } from './Traffic'
import { Card, Confirm, CopyField, StatusLabel } from './ui'

type Asking = 'stop' | 'rotate' | 'revoke' | 'delete' | null

function Connection({ stream, onRotate }: { stream: Stream; onRotate: () => void }) {
  const [key, setKey] = useState<string | null>(null)
  const getKey = async () => (await api<{ key: string }>(`/streams/${stream.id}/key`)).key
  return (
    <Card title="Encoder">
      <CopyField label="Server" value={stream.rtmpServer} />
      <CopyField label="Stream key" value={key ?? stream.maskedKey} copy={key ? undefined : getKey}>
        <button type="button" className="quiet"
          onClick={async () => setKey(key ? null : await getKey().catch(() => null))}>
          {key ? 'Hide' : 'Show'}
        </button>
        <button type="button" className="quiet" onClick={onRotate}>Replace</button>
      </CopyField>
      <p className="note">Choose a custom RTMP server in your encoder and paste both. Use H.264 video, AAC audio and a
        keyframe interval of 2 s.</p>
    </Card>
  )
}

const lifetimes = [[60, '1 hour'], [60 * 24, '1 day'], [60 * 24 * 7, '7 days'], [60 * 24 * 30, '30 days']] as const

function Playback({ stream, onRevoke }: { stream: Stream; onRevoke: () => void }) {
  const [minutes, setMinutes] = useState<number>(60)
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null)
  const [error, setError] = useState('')

  async function create() {
    setError('')
    try {
      setLink(await api(`/streams/${stream.id}/playback-token`, 'POST', { minutes }))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <Card title="Playback">
      {stream.access === 'public' ? <CopyField label="HLS URL" value={stream.playbackUrl} /> : <>
        <div className="link-maker">
          <label>
            Link works for
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {lifetimes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="button" onClick={create}>Create link</button>
          <button type="button" className="quiet" onClick={onRevoke}>Revoke all links</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {link && <CopyField label={`Works until ${new Date(link.expiresAt).toLocaleString()}`} value={link.url} />}
      </>}
    </Card>
  )
}

function Facts({ stream: s }: { stream: Stream }) {
  const live = s.status === 'live'
  return (
    <dl className="facts">
      <div><dt>Viewers now</dt><dd>{s.viewers.toLocaleString()}</dd></div>
      <div><dt>Input</dt><dd>{s.bitrateKbps === null ? 'None' : bitrate(s.bitrateKbps)}</dd></div>
      {s.width && <div><dt>Picture</dt><dd>{s.width} × {s.height}</dd></div>}
      {s.video && <div><dt>Codecs</dt><dd>{[s.video, s.audio].filter(Boolean).join(', ')}</dd></div>}
      {live && s.liveSince && (
        <div><dt>Live for</dt><dd>{duration((Date.now() - Date.parse(s.liveSince)) / 1000)}</dd></div>
      )}
      {s.lastSegmentAt && <div><dt>Newest segment</dt><dd>{ago(s.lastSegmentAt)}</dd></div>}
      <div><dt>Delivered, 24 h</dt><dd>{bytes(s.egress24h)}</dd></div>
    </dl>
  )
}

const waiting: Partial<Record<Stream['status'], string>> = {
  ready: 'The picture appears here once your encoder connects.',
  publishing: 'The encoder is connected. Waiting for the first segment.',
  offline: 'The encoder has disconnected. It can reconnect with the same key.',
  stopped: 'Encoders and viewers are turned away until you start this stream.',
}

const tabs = [['', 'Overview'], ['traffic', 'Traffic'], ['activity', 'Activity'], ['settings', 'Settings']] as const

export function StreamPage({ id, tab = '' }: { id: string; tab?: string }) {
  const { data: stream, error, refresh } = usePoll<Stream>(`/streams/${id}`)
  const [asking, setAsking] = useState<Asking>(null)
  const [failure, setFailure] = useState('')
  // Remounts the key field so a replaced key is never shown as current.
  const [keyVersion, setKeyVersion] = useState(0)
  const [, navigate] = useLocation()

  if (!stream) {
    return (
      <main>
        {error && <p className="banner" role="alert">{error.message}. <Link href="/">Back to streams</Link></p>}
      </main>
    )
  }

  const post = async (action: string) => {
    await api(`/streams/${id}/${action}`, 'POST')
    await refresh()
  }
  const run = (action: string) => {
    setFailure('')
    post(action).catch((err: Error) => setFailure(err.message))
  }
  const close = () => setAsking(null)

  return (
    <main>
      <header className="page-head">
        <div>
          <p className="crumbs"><Link href="/">Streams</Link> / {stream.name}</p>
          <h1>{stream.name} <StatusLabel status={stream.status} /></h1>
        </div>
        <div className="actions">
          {stream.status === 'stopped'
            ? <button className="primary" onClick={() => run('start')}>Start</button>
            : <>
              <button onClick={() => run('restart')}>Restart</button>
              <button onClick={() => setAsking('stop')}>Stop</button>
            </>}
        </div>
      </header>

      {(failure || error) && <p className="banner" role="alert">{failure || error?.message}</p>}
      {stream.error && <p className="banner" role="alert">{stream.error}</p>}

      <nav className="tabs" aria-label={stream.name}>
        {tabs.map(([key, label]) => (
          <Link key={key} href={`/streams/${id}${key && `/${key}`}`} aria-current={key === tab ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>

      {tab === '' && (
        <div className="stage">
          <Card title="Preview">
            <div className="screen">
              {stream.status === 'live' ? <Player stream={stream} /> : <p>{waiting[stream.status]}</p>}
            </div>
            <Facts stream={stream} />
          </Card>
          <div className="stack">
            <Connection key={keyVersion} stream={stream} onRotate={() => setAsking('rotate')} />
            <Playback key={stream.access} stream={stream} onRevoke={() => setAsking('revoke')} />
          </div>
        </div>
      )}
      {tab === 'traffic' && <TrafficReport streamId={id} />}
      {tab === 'activity' && <ActivityLog streamId={id} />}
      {tab === 'settings' && <>
        <Card title="Settings"><StreamForm stream={stream} onSaved={refresh} /></Card>
        <Card title="Delete this stream" note="Removes its key, metrics and activity for good."
          actions={<button className="danger-text" onClick={() => setAsking('delete')}>Delete stream</button>} />
      </>}

      {asking === 'stop' && (
        <Confirm title={`Stop ${stream.name}?`} action="Stop stream" onClose={close} onConfirm={() => post('stop')}>
          This disconnects the encoder and all viewers. The key and settings stay as they are.
        </Confirm>
      )}
      {asking === 'rotate' && (
        <Confirm title="Replace the stream key?" action="Replace key" onClose={close}
          onConfirm={async () => {
            await post('rotate-key')
            setKeyVersion((n) => n + 1)
          }}>
          The current key stops working and the encoder is disconnected. Paste the new key into your encoder to go live again.
        </Confirm>
      )}
      {asking === 'revoke' && (
        <Confirm title="Revoke all links?" action="Revoke links" onClose={close} onConfirm={() => post('revoke-tokens')}>
          Everyone watching through a signed link is cut off within a few seconds.
        </Confirm>
      )}
      {asking === 'delete' && (
        <Confirm title={`Delete ${stream.name}?`} action="Delete stream" onClose={close}
          onConfirm={async () => {
            await api(`/streams/${id}`, 'DELETE')
            navigate('/')
          }}>
          Its key, metrics and activity are removed for good, and the playback URL stops working.
        </Confirm>
      )}
    </main>
  )
}
