import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'

process.env.DATABASE_URL = 'postgres://unused'
process.env.ENGINE_SECRET = 'unused'
process.env.APP_SECRET = 'only-for-tests-only-for-tests-only-for-tests'
const { signWebhook } = await import('../src/secrets.ts')
const { eventFor } = await import('../src/webhooks.ts')

test('status changes that reach webhooks', () => {
  assert.equal(eventFor('ready', 'publishing'), null)
  assert.equal(eventFor('publishing', 'live'), 'stream.online')
  assert.equal(eventFor('live', 'live'), null)
  assert.equal(eventFor('live', 'error'), 'stream.error')
  assert.equal(eventFor('error', 'live'), 'stream.online')
  assert.equal(eventFor('live', 'offline'), 'stream.offline')
  assert.equal(eventFor('error', 'offline'), 'stream.offline')
  assert.equal(eventFor('live', 'publishing'), 'stream.offline')
  assert.equal(eventFor('publishing', 'offline'), null)
})

test('webhook signature can be checked the way the docs describe', () => {
  const header = signWebhook('whsec_x', '{"a":1}', 1_800_000_000)
  const expected = createHmac('sha256', 'whsec_x').update('1800000000.{"a":1}').digest('hex')
  assert.equal(header, `t=1800000000,v1=${expected}`)
})
