import 'fastify'

export type Scope = 'read' | 'manage'

declare module 'fastify' {
  interface FastifyRequest {
    /** who is calling: an email address, or the name of an API key */
    actor: string
  }
  interface FastifyContextConfig {
    /** smallest API key scope that may call the route; without it, only a signed-in admin can */
    scope?: Scope
  }
}

export const read = { config: { scope: 'read' } } as const
export const manage = { config: { scope: 'manage' } } as const

export class HttpError extends Error {
  statusCode: number
  constructor(statusCode: number, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}
