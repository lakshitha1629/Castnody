import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { logEvent, query } from './db.ts'
import { decrypt, signWebhook } from './secrets.ts'
import type { StreamRow } from './streams.ts'

export const webhookEvents = ['stream.online', 'stream.offline', 'stream.error'] as const
export type WebhookEvent = (typeof webhookEvents)[number]

const RETRY_AFTER_SECONDS = [10, 60, 300, 1800, 7200]

export function eventFor(before: StreamRow['status'], after: StreamRow['status']): WebhookEvent | null {
  if (before === after) return null
  if (after === 'live') return 'stream.online'
  if (after === 'error') return 'stream.error'
  // An encoder that connected but never produced video was never online.
  return before === 'live' || before === 'error' ? 'stream.offline' : null
}

type StreamInfo = Pick<StreamRow, 'id' | 'name' | 'slug'>

export async function queueEvent(event: WebhookEvent, stream: StreamInfo, error: string | null = null): Promise<void> {
  const body = {
    id: randomUUID(),
    event,
    createdAt: new Date(),
    stream: {
      id: stream.id,
      name: stream.name,
      slug: stream.slug,
      playbackUrl: `${config.playbackUrl}/hls/${stream.slug}/index.m3u8`,
    },
    ...(error && { error }),
  }
  await query(`insert into webhook_deliveries (webhook_id, event, body)
    select id, $1, $2 from webhooks where $1 = any(events)`, [event, JSON.stringify(body)])
}

export async function queueTest(webhookId: string): Promise<void> {
  const body = { id: randomUUID(), event: 'test', createdAt: new Date() }
  await query("insert into webhook_deliveries (webhook_id, event, body) values ($1, 'test', $2)",
    [webhookId, JSON.stringify(body)])
}

type Delivery = { id: string; event: string; body: string; attempts: number; url: string; secret_enc: string }

async function post(d: Delivery): Promise<{ ok: boolean; result: string }> {
  try {
    const res = await fetch(d.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'Castnody-Webhook',
        'castnody-event': d.event,
        'castnody-delivery': d.id,
        'castnody-signature': signWebhook(decrypt(d.secret_enc), d.body, Math.floor(Date.now() / 1000)),
      },
      body: d.body,
      // A redirect could point the request at a service on our own network.
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    await res.body?.cancel()
    return { ok: res.ok, result: `HTTP ${res.status}` }
  } catch (err) {
    const { message, cause } = err as Error & { cause?: { code?: string } }
    return { ok: false, result: cause?.code ?? message }
  }
}

async function deliver(d: Delivery): Promise<void> {
  const { ok, result } = await post(d)
  const wait = RETRY_AFTER_SECONDS[d.attempts]
  const status = ok ? 'delivered' : wait === undefined ? 'failed' : 'pending'
  await query(`update webhook_deliveries set status = $2, result = $3, attempts = attempts + 1,
    next_attempt_at = now() + make_interval(secs => $4) where id = $1`, [d.id, status, result, wait ?? 0])
  if (status === 'failed') {
    await logEvent(null, 'error', `Gave up sending ${d.event} to ${new URL(d.url).host}: ${result}`)
  }
}

export async function sendDue(): Promise<void> {
  const due = await query<Delivery>(`
    select d.id, d.event, d.body, d.attempts, w.url, w.secret_enc
    from webhook_deliveries d join webhooks w on w.id = d.webhook_id
    where d.status = 'pending' and d.next_attempt_at <= now()
    order by d.created_at limit 50`)
  await Promise.all(due.map(deliver))
}
