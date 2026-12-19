import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.DATABASE_URL = 'postgres://unused'
process.env.ENGINE_SECRET = 'unused'
process.env.APP_SECRET = 'only-for-tests-only-for-tests-only-for-tests'
const s = await import('../src/secrets.ts')

const now = 1_800_000_000_000
const later = now / 1000 + 60

test('stream keys decrypt back, and encrypt differently each time', () => {
  const stored = s.encrypt('abc')
  assert.equal(s.decrypt(stored), 'abc')
  assert.notEqual(stored, s.encrypt('abc'))
})

test('passwords', async () => {
  const hash = await s.hashPassword('correct horse')
  assert.equal(await s.checkPassword('correct horse', hash), true)
  assert.equal(await s.checkPassword('wrong', hash), false)
})

test('playback token is bound to stream, version, expiry and kind', () => {
  const token = s.playbackToken('a', 1, later)
  assert.deepEqual(s.checkPlaybackToken(token, 'a', 1, now), { preview: false })
  assert.equal(s.checkPlaybackToken(token, 'b', 1, now), null)
  assert.equal(s.checkPlaybackToken(token, 'a', 2, now), null)
  assert.equal(s.checkPlaybackToken(token, 'a', 1, now + 61_000), null)
  assert.equal(s.checkPlaybackToken(token.replace('.v.', '.p.'), 'a', 1, now), null)
  assert.equal(s.checkPlaybackToken(token.replace(String(later), String(later + 999)), 'a', 1, now), null)
  assert.equal(s.checkPlaybackToken('', 'a', 1, now), null)
})

test('session ids only work for the stream they were made for', () => {
  const sid = s.newSessionId('a')
  assert.equal(s.validSessionId(sid, 'a'), true)
  assert.equal(s.validSessionId(sid, 'b'), false)
  assert.equal(s.validSessionId('x.y', 'a'), false)
})
