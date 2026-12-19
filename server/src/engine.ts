import { config } from './config.ts'

// Thin client for MediaMTX (v1.22): control API and HLS output.

export type EnginePath = {
  name: string
  online: boolean
  inboundBytes: number
  source: { type: string; id: string } | null
  tracks2: { codec: string; codecProps: { width?: number; height?: number } | null }[]
}

export const enginePath = (slug: string) => `live/${slug}`

async function call(path: string, method = 'GET'): Promise<Response> {
  const res = await fetch(config.engineApi + path, { method, signal: AbortSignal.timeout(5000) })
  if (!res.ok && res.status !== 404) throw new Error(`engine ${method} ${path} returned ${res.status}`)
  return res
}

export async function listPaths(): Promise<EnginePath[]> {
  const paths: EnginePath[] = []
  for (let page = 0, pages = 1; page < pages; page++) {
    const body = await (await call(`/v3/paths/list?itemsPerPage=100&page=${page}`)).json()
    pages = body.pageCount
    paths.push(...body.items)
  }
  return paths
}

/** Drops whoever is publishing to the stream. Returns false if nobody was. */
export async function kickPublisher(slug: string): Promise<boolean> {
  const res = await call(`/v3/paths/get/${enginePath(slug)}`)
  if (res.status === 404) return false
  const { source } = (await res.json()) as EnginePath
  if (source?.type !== 'rtmpConn') return false
  return (await call(`/v3/rtmp/conns/kick/${source.id}`, 'POST')).ok
}

// The bearer secret marks us as a CDN, which skips the engine's own
// cookie-based viewer sessions. The edge does that job itself.
export function fetchHls(slug: string, file: string): Promise<Response> {
  return fetch(`${config.engineHls}/${enginePath(slug)}/${file}`, {
    headers: { authorization: `Bearer ${config.engineSecret}` },
    signal: AbortSignal.timeout(10_000),
  })
}
