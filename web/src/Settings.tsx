import { useState, type FormEvent, type ReactNode } from 'react'
import { api, usePoll, type ApiError } from './api'
import { ago } from './format'
import { Card, Confirm, CopyField, Dialog } from './ui'

export const REPO = 'https://github.com/lakshitha1629/Castnody'
export const SPONSOR = 'https://github.com/sponsors/lakshitha1629'

/** A form in a dialog whose result is a secret that can only be read once. */
function SecretDialog({ title, path, field, action, label, explain, body, onClose, children }: {
  title: string
  path: string
  field: string
  action: string
  label: string
  explain: string
  body: (form: FormData) => unknown
  onClose: () => void
  children: ReactNode
}) {
  const [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const created = await api<Record<string, string>>(path, 'POST', body(new FormData(e.currentTarget)))
      setSecret(created[field]!)
    } catch (err) {
      setError((err as ApiError).message)
    }
    setBusy(false)
  }

  return (
    <Dialog title={title} onClose={onClose}>
      {secret ? <>
        <CopyField label={label} value={secret} />
        <p className="note">{explain}</p>
        <div className="dialog-actions"><button className="primary" onClick={onClose}>Done</button></div>
      </> : (
        <form className="stream-form" onSubmit={submit}>
          {children}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" onClick={onClose}>Cancel</button>
            <button className="primary" disabled={busy}>{action}</button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

type ApiKey = { id: string; name: string; hint: string; scope: 'read' | 'manage'; lastUsedAt: string | null }

function ApiKeys() {
  const { data: keys, error, refresh } = usePoll<ApiKey[]>('/api-keys', 15_000)
  const [adding, setAdding] = useState(false)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  return (
    <Card title="API keys" note="For scripts and other systems that create streams or read their numbers." flush
      actions={<button onClick={() => setAdding(true)}>Create key</button>}>
      {error && <p className="banner" role="alert">{error.message}</p>}
      {keys?.length === 0 && <p className="nothing">No API keys yet.</p>}
      <ul className="rows">
        {keys?.map((k) => (
          <li key={k.id}>
            <div>
              <strong>{k.name}</strong>
              <span>{k.scope === 'manage' ? 'Can manage streams' : 'Read only'}, starts with <code>{k.hint}</code></span>
            </div>
            <span>{k.lastUsedAt ? `Used ${ago(k.lastUsedAt)}` : 'Never used'}</span>
            <button className="quiet" onClick={() => setRevoking(k)} aria-label={`Revoke ${k.name}`}>Revoke</button>
          </li>
        ))}
      </ul>
      {adding && (
        <SecretDialog title="Create an API key" path="/api-keys" field="key" action="Create key" label="API key"
          explain="Copy it now. It isn't shown again."
          body={(f) => ({ name: f.get('name'), scope: f.get('scope') })}
          onClose={() => { setAdding(false); refresh() }}>
          <label>Name<input name="name" required maxLength={80} autoFocus placeholder="Website integration" /></label>
          <fieldset>
            <legend>What it can do</legend>
            <label className="choice"><input type="radio" name="scope" value="read" defaultChecked />
              <span>Read streams, metrics and activity</span></label>
            <label className="choice"><input type="radio" name="scope" value="manage" />
              <span>Also create, change and delete streams, and see stream keys</span></label>
          </fieldset>
        </SecretDialog>
      )}
      {revoking && (
        <Confirm title={`Revoke ${revoking.name}?`} action="Revoke key" onClose={() => setRevoking(null)}
          onConfirm={async () => { await api(`/api-keys/${revoking.id}`, 'DELETE'); await refresh() }}>
          Anything using this key stops working straight away.
        </Confirm>
      )}
    </Card>
  )
}

type Delivery = {
  id: string
  event: string
  status: 'pending' | 'delivered' | 'failed'
  attempts: number
  result: string | null
  createdAt: string
}
type Webhook = { id: string; url: string; events: string[]; deliveries: Delivery[] }

const eventNames: Record<string, string> = {
  'stream.online': 'Goes live',
  'stream.offline': 'Goes offline',
  'stream.error': 'Has a problem',
}

function outcome(d: Delivery): string {
  if (d.status === 'delivered') return `Delivered, ${d.result}`
  if (d.status === 'failed') return `Gave up after ${d.attempts} tries, ${d.result}`
  return d.attempts ? `Retrying, ${d.result}` : 'Sending'
}

function Webhooks() {
  const { data: hooks, error, refresh } = usePoll<Webhook[]>('/webhooks')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Webhook | null>(null)
  const [failure, setFailure] = useState('')

  async function test(id: string) {
    setFailure('')
    try {
      await api(`/webhooks/${id}/test`, 'POST')
      await refresh()
    } catch (err) {
      setFailure((err as Error).message)
    }
  }

  return (
    <Card title="Webhooks" flush
      note="Sends a signed request to your server when a stream's status changes. Failed requests are tried again for about two and a half hours."
      actions={<button onClick={() => setAdding(true)}>Add webhook</button>}>
      {(error || failure) && <p className="banner" role="alert">{failure || error?.message}</p>}
      {hooks?.length === 0 && <p className="nothing">No webhooks yet.</p>}
      <ul className="rows">
        {hooks?.map((h) => (
          <li key={h.id}>
            <div>
              <strong>{h.url}</strong>
              <span>{h.events.map((e) => eventNames[e] ?? e).join(', ')}</span>
              {h.deliveries.length > 0 && (
                <ol className="deliveries">
                  {h.deliveries.map((d) => (
                    <li key={d.id} className={`delivery-${d.status}`}>
                      <span>{d.event}</span><span>{outcome(d)}</span><span>{ago(d.createdAt)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <button className="quiet" onClick={() => test(h.id)}>Send test</button>
            <button className="quiet" onClick={() => setRemoving(h)} aria-label={`Remove ${h.url}`}>Remove</button>
          </li>
        ))}
      </ul>
      {adding && (
        <SecretDialog title="Add a webhook" path="/webhooks" field="secret" action="Add webhook" label="Signing secret"
          explain="Copy it now. It isn't shown again. Use it to check that requests really come from here."
          body={(f) => ({ url: f.get('url'), events: f.getAll('events') })}
          onClose={() => { setAdding(false); refresh() }}>
          <label>URL<input name="url" type="url" required autoFocus placeholder="https://example.com/hooks/streams" /></label>
          <fieldset>
            <legend>Send when a stream</legend>
            {Object.entries(eventNames).map(([event, label]) => (
              <label className="choice" key={event}>
                <input type="checkbox" name="events" value={event} defaultChecked /><span>{label}</span>
              </label>
            ))}
          </fieldset>
        </SecretDialog>
      )}
      {removing && (
        <Confirm title="Remove this webhook?" action="Remove webhook" onClose={() => setRemoving(null)}
          onConfirm={async () => { await api(`/webhooks/${removing.id}`, 'DELETE'); await refresh() }}>
          {removing.url} won't get any more requests, including ones waiting to be retried.
        </Confirm>
      )}
    </Card>
  )
}

export function Settings({ version }: { version: string }) {
  return (
    <main>
      <header className="page-head"><h1>Settings</h1></header>
      <ApiKeys />
      <Webhooks />
      <Card title="About">
        <p>Castnody {version} is free software under the GNU AGPL, version 3.</p>
        <p className="about-links">
          <a href={REPO}>Source code</a>
          <a href={`${REPO}/issues/new/choose`}>Report a problem</a>
          <a href={SPONSOR}>Sponsor</a>
        </p>
      </Card>
    </main>
  )
}
