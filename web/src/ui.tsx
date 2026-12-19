import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Status } from './api'
import { statusText } from './format'

export function StatusLabel({ status }: { status: Status }) {
  return <span className={`status status-${status}`}>{statusText[status]}</span>
}

/** A titled box around an inset panel. `flush` is for lists that run to the panel's edge. */
export function Card({ title, note, actions, flush, children }: {
  title?: string
  note?: ReactNode
  actions?: ReactNode
  flush?: boolean
  children?: ReactNode
}) {
  return (
    <section className="card">
      {title && (
        <header>
          <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children && <div className={flush ? 'well flush' : 'well'}>{children}</div>}
    </section>
  )
}

export function CopyField({ label, value, copy, children }: {
  label: string
  value: string
  /** what to put on the clipboard, when it isn't the visible value */
  copy?: () => Promise<string>
  children?: ReactNode
}) {
  const [note, setNote] = useState('Copy')
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(copy ? await copy() : value)
      setNote('Copied')
    } catch {
      // The clipboard API needs HTTPS or localhost.
      setNote('Select and copy by hand')
    }
    setTimeout(() => setNote('Copy'), 2000)
  }
  return (
    <div className="copy-field">
      <span className="label">{label}</span>
      <code>{value}</code>
      <div className="copy-actions">
        {children}
        <button type="button" className="quiet" onClick={onCopy} aria-label={`Copy ${label.toLowerCase()}`}>
          <span aria-live="polite">{note}</span>
        </button>
      </div>
    </div>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="dialog-title">
      <h2 id="dialog-title">{title}</h2>
      <div className="well">{children}</div>
    </dialog>
  )
}

export function Confirm({ title, action, onConfirm, onClose, children }: {
  title: string
  action: string
  onConfirm: () => Promise<void>
  onClose: () => void
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{children}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="danger" disabled={busy} onClick={run}>{action}</button>
      </div>
    </Dialog>
  )
}

export function RangePicker<T extends string>({ options, value, onChange }: {
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="range" role="group" aria-label="Time range">
      {options.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  )
}
