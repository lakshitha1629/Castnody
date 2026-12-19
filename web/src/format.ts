import type { Status } from './api'

export const statusText: Record<Status, string> = {
  ready: 'Waiting for encoder',
  publishing: 'Connecting',
  live: 'Live',
  offline: 'Offline',
  error: 'Problem',
  stopped: 'Stopped',
}

export function bytes(n: number): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000
    i++
  }
  return `${n.toFixed(i === 0 || n >= 100 ? 0 : 1)} ${units[i]}`
}

export function bitrate(kbps: number): string {
  return kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${Math.round(kbps)} kbps`
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} days`
}

export const ago = (at: string) => `${duration((Date.now() - Date.parse(at)) / 1000)} ago`

export const clock = (at: string, withDate: boolean) =>
  new Date(at).toLocaleString(undefined, {
    ...(withDate && { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit',
  })

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`
