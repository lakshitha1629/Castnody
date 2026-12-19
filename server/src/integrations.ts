import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { logEvent, query } from './db.ts'
import { HttpError } from './http.ts'
import { encrypt, randomSecret, sha256 } from './secrets.ts'
import { queueTest, webhookEvents } from './webhooks.ts'

const byId = z.object({ id: z.uuid('Not a valid id') })

const newKey = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  scope: z.enum(['read', 'manage']),
})

const newWebhook = z.object({
  url: z.url({ protocol: /^https?$/, error: 'Enter a full http:// or https:// address' }).max(500),
  events: z.array(z.enum(webhookEvents)).min(1, 'Choose at least one event').transform((e) => [...new Set(e)]),
})

/** API keys and webhooks. No route here sets a scope, so API keys can't reach them. */
export async function integrationRoutes(admin: FastifyInstance): Promise<void> {
  admin.get('/api-keys', () => query(`
    select id, name, hint, scope, created_at as "createdAt", last_used_at as "lastUsedAt"
    from api_keys order by created_at`))

  admin.post('/api-keys', async (req, reply) => {
    const { name, scope } = newKey.parse(req.body)
    const key = `cst_${randomSecret(32)}`
    await query('insert into api_keys (name, token_hash, hint, scope) values ($1, $2, $3, $4)',
      [name, sha256(key), key.slice(0, 8), scope])
    await logEvent(null, 'info', `API key "${name}" created (${scope})`, req.actor)
    return reply.code(201).header('cache-control', 'no-store').send({ key })
  })

  admin.delete('/api-keys/:id', async (req, reply) => {
    const [key] = await query<{ name: string }>('delete from api_keys where id = $1 returning name',
      [byId.parse(req.params).id])
    if (!key) throw new HttpError(404, 'API key not found')
    await logEvent(null, 'warn', `API key "${key.name}" revoked`, req.actor)
    return reply.code(204).send()
  })

  admin.get('/webhooks', () => query(`
    select w.id, w.url, w.events, w.created_at as "createdAt",
      (select coalesce(json_agg(d), '[]') from (
        select id, event, status, attempts, result, created_at as "createdAt" from webhook_deliveries
        where webhook_id = w.id order by created_at desc limit 5
      ) d) as deliveries
    from webhooks w order by w.created_at`))

  admin.post('/webhooks', async (req, reply) => {
    const { url, events } = newWebhook.parse(req.body)
    const secret = `whsec_${randomSecret(32)}`
    await query('insert into webhooks (url, events, secret_enc) values ($1, $2, $3)', [url, events, encrypt(secret)])
    await logEvent(null, 'info', `Webhook added for ${new URL(url).host}`, req.actor)
    return reply.code(201).header('cache-control', 'no-store').send({ secret })
  })

  admin.delete('/webhooks/:id', async (req, reply) => {
    const [hook] = await query<{ url: string }>('delete from webhooks where id = $1 returning url',
      [byId.parse(req.params).id])
    if (!hook) throw new HttpError(404, 'Webhook not found')
    await logEvent(null, 'warn', `Webhook removed for ${new URL(hook.url).host}`, req.actor)
    return reply.code(204).send()
  })

  admin.post('/webhooks/:id/test', async (req, reply) => {
    const { id } = byId.parse(req.params)
    const [hook] = await query('select 1 from webhooks where id = $1', [id])
    if (!hook) throw new HttpError(404, 'Webhook not found')
    await queueTest(id)
    return reply.code(202).send({})
  })
}
