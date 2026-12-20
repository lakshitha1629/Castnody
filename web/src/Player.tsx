import type Hls from 'hls.js'
import { useEffect, useRef, useState } from 'react'
import { api, type Stream } from './api'

// Preview tokens keep the dashboard out of the viewer count.
async function previewUrl(stream: Pick<Stream, 'id' | 'slug'>): Promise<string> {
  const { token } = await api<{ token: string }>(
    `/streams/${stream.id}/playback-token`, 'POST', { preview: true, minutes: 720 })
  return `/hls/${stream.slug}/index.m3u8?token=${token}`
}

async function attach(video: HTMLVideoElement, url: string, onFail: () => void): Promise<Hls | null> {
  const { default: Hls } = await import('hls.js')
  if (!Hls.isSupported()) {
    video.src = url
    video.onerror = onFail
    return null
  }
  const hls = new Hls({ liveSyncDurationCount: 2 })
  hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) onFail() })
  hls.loadSource(url)
  hls.attachMedia(video)
  return hls
}

export function Player({ stream }: { stream: Stream }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [attempt, setAttempt] = useState(0)
  const { id, slug } = stream

  useEffect(() => {
    const video = ref.current!
    let hls: Hls | null = null
    let closed = false
    let retry: number | undefined
    const tryAgain = () => { if (!closed) retry = window.setTimeout(() => setAttempt((n) => n + 1), 3000) }

    previewUrl({ id, slug })
      .then((url) => (closed ? null : attach(video, url, tryAgain)))
      .then((instance) => {
        if (closed) instance?.destroy()
        else hls = instance
      })
      .catch(tryAgain)
    return () => {
      closed = true
      clearTimeout(retry)
      hls?.destroy()
      video.removeAttribute('src')
    }
  }, [id, slug, attempt])

  return <video ref={ref} className="player" controls muted autoPlay playsInline aria-label={`${stream.name} preview`} />
}

const SNAPSHOT_EVERY = 60_000

/** A still from the live stream. Costs one segment a minute instead of a full viewer. */
export function Snapshot({ stream }: { stream: Stream }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { id, slug } = stream

  useEffect(() => {
    let closed = false
    let release = () => {}

    async function take() {
      release()
      if (document.hidden) return
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      let hls: Hls | null = null
      let done = false
      release = () => {
        done = true
        hls?.destroy()
        video.removeAttribute('src')
      }
      // The start position can fall just before the first frame. hls.js only skips such a gap while playing.
      video.onprogress = video.onseeking = () => {
        const { buffered } = video
        // 0.1 s in, because browsers round currentTime down
        if (buffered.length && video.currentTime < buffered.start(0)) video.currentTime = buffered.start(0) + 0.1
      }
      video.onloadeddata = video.onseeked = () => {
        if (done || video.seeking || video.readyState < video.HAVE_CURRENT_DATA) return
        const canvas = ref.current
        if (canvas && !closed) {
          canvas.width = 640
          canvas.height = Math.round((640 * video.videoHeight) / video.videoWidth) || 360
          canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
        }
        release()
      }
      try {
        const url = await previewUrl({ id, slug })
        if (done || closed) return
        hls = await attach(video, url, () => release())
        if (done || closed) hls?.destroy()
      } catch {
        // No picture this time. The tile still shows the stream's status.
      }
    }

    take()
    const timer = setInterval(take, SNAPSHOT_EVERY)
    return () => {
      closed = true
      clearInterval(timer)
      release()
    }
  }, [id, slug])

  return <canvas ref={ref} aria-hidden="true" />
}
