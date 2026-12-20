import type { StreamRow } from './streams.ts'

/** Segments follow keyframes, and some encoders leave 8-10 s between those. */
export const STALE_MS = 20_000

export type Observation = {
  online: boolean
  /** when this publisher was first seen */
  since: number
  lastSegmentAt: number | null
  codecs: string[]
}

export function nextStatus(
  previous: StreamRow['status'], seen: Observation, now: number,
): { status: StreamRow['status']; error: string | null } {
  if (!seen.online) return { status: previous === 'ready' ? 'ready' : 'offline', error: null }
  if (seen.lastSegmentAt !== null) {
    if (now - seen.lastSegmentAt < STALE_MS) return { status: 'live', error: null }
    return { status: 'error', error: 'The encoder is connected but no new segments are arriving.' }
  }
  if (now - seen.since < STALE_MS) return { status: 'publishing', error: null }
  const input = seen.codecs.join(' + ') || 'no tracks'
  return { status: 'error', error: `No HLS output from this input (${input}). Send H.264 video with AAC audio.` }
}

/** Over the limit by more than 10% for three samples in a row. */
export function overLimit(samples: number[], limitKbps: number | null): boolean {
  return limitKbps !== null && samples.length >= 3 && samples.slice(-3).every((kbps) => kbps > limitKbps * 1.1)
}
