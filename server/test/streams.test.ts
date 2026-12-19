import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextStatus, overLimit, STALE_MS } from '../src/health.ts'
import { ipAllowed, isIpOrRange } from '../src/ip.ts'
import { addParams, firstUri, lastUri } from '../src/playlist.ts'

test('playlist parameters reach every URI', () => {
  const out = addParams('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:2,\nseg1.ts\nseg2.ts?a=1\n', { sid: 'x' })
  assert.equal(out, '#EXTM3U\n#EXT-X-MAP:URI="init.mp4?sid=x"\n#EXTINF:2,\nseg1.ts?sid=x\nseg2.ts?a=1&sid=x\n')
  assert.equal(firstUri('#EXTM3U\na.ts\nb.ts\n'), 'a.ts')
  assert.equal(lastUri('#EXTM3U\na.ts\nb.ts\n'), 'b.ts')
})

test('publisher allowlist', () => {
  assert.equal(ipAllowed('1.2.3.4', []), true)
  assert.equal(ipAllowed('10.1.2.3', ['10.0.0.0/8']), true)
  assert.equal(ipAllowed('::ffff:10.1.2.3', ['10.0.0.0/8']), true)
  assert.equal(ipAllowed('11.1.2.3', ['10.0.0.0/8', '2001:db8::/32']), false)
  assert.equal(ipAllowed('2001:db8::1', ['2001:db8::/32']), true)
  for (const bad of ['', 'host', '10.0.0.0/33', '10.0.0.0/', '10.0.0.0/8/1']) assert.equal(isIpOrRange(bad), false)
})

test('stream status', () => {
  const now = 1_000_000
  const seen = { online: true, since: now, lastSegmentAt: null, codecs: ['H265'] }
  assert.equal(nextStatus('ready', { ...seen, online: false }, now).status, 'ready')
  assert.equal(nextStatus('live', { ...seen, online: false }, now).status, 'offline')
  assert.equal(nextStatus('ready', seen, now).status, 'publishing')
  assert.equal(nextStatus('publishing', { ...seen, lastSegmentAt: now }, now).status, 'live')
  assert.equal(nextStatus('live', { ...seen, lastSegmentAt: now - STALE_MS }, now).status, 'error')
  const unsupported = nextStatus('publishing', { ...seen, since: now - STALE_MS }, now)
  assert.equal(unsupported.status, 'error')
  assert.match(unsupported.error!, /H265/)
})

test('a short bitrate spike is not over the limit', () => {
  assert.equal(overLimit([9000, 2000, 9000], 5000), false)
  assert.equal(overLimit([9000, 9000], 5000), false)
  assert.equal(overLimit([5400, 5400, 5400], 5000), false)
  assert.equal(overLimit([9000, 9000, 9000], 5000), true)
  assert.equal(overLimit([9000, 9000, 9000], null), false)
})
