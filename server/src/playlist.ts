/** Adds query parameters to every URI in an HLS playlist. */
export function addParams(playlist: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString()
  const withQuery = (uri: string) => uri + (uri.includes('?') ? '&' : '?') + query
  return playlist
    .split('\n')
    .map((line) => {
      if (line.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_, uri) => `URI="${withQuery(uri)}"`)
      return line.trim() ? withQuery(line.trim()) : line
    })
    .join('\n')
}

export function firstUri(playlist: string): string | undefined {
  return playlist.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'))
}

export function lastUri(playlist: string): string | undefined {
  return playlist.split('\n').map((l) => l.trim()).findLast((l) => l && !l.startsWith('#'))
}
