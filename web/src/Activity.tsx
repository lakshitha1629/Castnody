import { useDeferredValue, useState } from 'react'
import { usePoll, type LogEntry } from './api'

export function ActivityLog({ streamId }: { streamId?: string }) {
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search)
  const params = new URLSearchParams({ q, ...(streamId && { stream: streamId }) })
  const { data: entries, error } = usePoll<LogEntry[]>(`/events?${params}`)

  return (
    <>
      <input type="search" className="search" placeholder="Search activity" aria-label="Search activity"
        value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && <p className="banner" role="alert">{error.message}</p>}
      {entries?.length === 0 && <p className="note">{q ? `Nothing matches "${q}".` : 'Nothing has happened yet.'}</p>}
      <ol className="log">
        {entries?.map((e) => (
          <li key={e.id} className={`log-${e.level}`}>
            <time dateTime={e.at}>{new Date(e.at).toLocaleString(undefined, {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
            })}</time>
            <span>{e.message}</span>
            <span className="log-source">{[!streamId && e.stream, e.actor].filter(Boolean).join(', ')}</span>
          </li>
        ))}
      </ol>
    </>
  )
}

export function Activity() {
  return (
    <main>
      <header className="page-head"><h1>Activity</h1></header>
      <ActivityLog />
    </main>
  )
}
