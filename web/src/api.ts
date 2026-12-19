import { useCallback, useEffect, useState } from 'react'

export type Status = 'ready' | 'publishing' | 'live' | 'offline' | 'error' | 'stopped'

export type Stream = {
  id: string
  name: string
  slug: string
  access: 'public' | 'protected'
  maxBitrateKbps: number | null
  maxViewers: number | null
  allowedIps: string[]
  status: Status
  error: string | null
  liveSince: string | null
  lastActiveAt: string | null
  lastSegmentAt: string | null
  bitrateKbps: number | null
  video: string | null
  audio: string | null
  width: number | null
  height: number | null
  viewers: number
  egress24h: number
  rtmpServer: string
  maskedKey: string
  playbackUrl: string
}

export type Point = { at: string; ingress: number; egress: number; viewers: number; live_seconds: number }
export type Metrics = { points: Point[]; sessions: number; avgSeconds: number }
export type LogEntry = {
  id: number
  level: 'info' | 'warn' | 'error'
  message: string
  actor: string | null
  at: string
  stream: string | null
}
export type Host = {
  latest: {
    at: string
    cpu: number
    load1: number
    memUsed: number
    memTotal: number
    diskUsed: number
    diskTotal: number
  } | null
}

export class ApiError extends Error {
  status: number
  field?: string
  constructor(status: number, message: string, field?: string) {
    super(message)
    this.status = status
    this.field = field
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Can't reach the server")
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('signed-out'))
    throw new ApiError(res.status, data.error ?? `The server returned an error (${res.status})`, data.field)
  }
  return data
}

/** Loads a path and keeps it fresh. Pauses while the tab is hidden. */
export function usePoll<T>(path: string, ms = 5000) {
  const [state, setState] = useState<{ path: string; data?: T; error?: ApiError }>({ path })

  const refresh = useCallback(async () => {
    try {
      const data = await api<T>(path)
      setState({ path, data })
    } catch (err) {
      setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: err as ApiError }))
    }
  }, [path])

  useEffect(() => {
    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, ms)
    return () => clearInterval(timer)
  }, [refresh, ms])

  const current = state.path === path ? state : { path }
  return { data: current.data, error: current.error, refresh }
}
