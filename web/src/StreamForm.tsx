import { useState, type FormEvent } from 'react'
import { api, ApiError, type Stream } from './api'

const slugify = (name: string) =>
  name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-').slice(0, 50)
    .replace(/-$/, '')

const optionalNumber = (value: FormDataEntryValue | null) => (value ? Number(value) : null)

/** Creates a stream, or edits one when `stream` is given. */
export function StreamForm({ stream, onSaved, onCancel }: {
  stream?: Stream
  onSaved: (stream: Stream) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(stream?.name ?? '')
  const [slug, setSlug] = useState<string | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const creating = !stream

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const body = {
      name,
      access: form.get('access'),
      maxBitrateKbps: optionalNumber(form.get('maxBitrateKbps')),
      maxViewers: optionalNumber(form.get('maxViewers')),
      allowedIps: String(form.get('allowedIps')).split(/[\s,]+/).filter(Boolean),
      ...(creating && { slug: slug ?? slugify(name) }),
    }
    setState('saving')
    setError(null)
    try {
      const saved = await api<Stream>(creating ? '/streams' : `/streams/${stream.id}`, creating ? 'POST' : 'PATCH', body)
      setState('saved')
      onSaved(saved)
    } catch (err) {
      setError(err as ApiError)
      setState('idle')
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setState('idle')} className="stream-form">
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoFocus={creating}
          placeholder="News Live" />
      </label>
      {creating && (
        <label>
          Slug
          <input value={slug ?? slugify(name)} onChange={(e) => setSlug(e.target.value)} required
            pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" maxLength={50} title="Lowercase letters, numbers and hyphens" />
          <small>Part of the playback URL. It can't be changed later.</small>
        </label>
      )}
      <fieldset>
        <legend>Who can watch</legend>
        <label className="choice">
          <input type="radio" name="access" value="public" defaultChecked={stream?.access !== 'protected'} />
          <span>Anyone with the URL</span>
        </label>
        <label className="choice">
          <input type="radio" name="access" value="protected" defaultChecked={stream?.access === 'protected'} />
          <span>Only people with a signed link that expires</span>
        </label>
      </fieldset>
      <details open={Boolean(stream)}>
        <summary>Limits</summary>
        <div className="pair">
          <label>
            Input bitrate, kbps
            <input name="maxBitrateKbps" type="number" min={1} max={1000000} defaultValue={stream?.maxBitrateKbps ?? ''}
              placeholder="No limit" />
          </label>
          <label>
            Viewers at once
            <input name="maxViewers" type="number" min={1} max={1000000} defaultValue={stream?.maxViewers ?? ''}
              placeholder="No limit" />
          </label>
        </div>
        <label>
          Encoder IP addresses
          <input name="allowedIps" defaultValue={stream?.allowedIps.join(', ')} placeholder="Any address" />
          <small>Separate addresses or CIDR ranges with commas.</small>
        </label>
      </details>
      {error && <p className="form-error" role="alert">{error.message}</p>}
      <div className="dialog-actions">
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        <button className="primary" disabled={state === 'saving'}>
          {creating ? 'Create stream' : state === 'saved' ? 'Changes saved' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
