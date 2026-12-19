import {
  createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual,
} from 'node:crypto'
import { config } from './config.ts'

const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', config.appSecret, '', purpose, 32))
const storageKey = derive('stream-key')
const playbackSigning = derive('playback')
const sessionSigning = derive('viewer-session')

export const randomSecret = (bytes = 24) => randomBytes(bytes).toString('base64url')
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

function sign(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url')
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', storageKey, iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export function decrypt(stored: string): string {
  const raw = Buffer.from(stored, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', storageKey, raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return decipher.update(raw.subarray(28), undefined, 'utf8') + decipher.final('utf8')
}

function scryptHash(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 2 ** 20 }, (err, key) =>
      err ? reject(err) : resolve(key))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}:${(await scryptHash(password, salt)).toString('base64')}`
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', hash = ''] = stored.split(':')
  const expected = Buffer.from(hash, 'base64')
  const actual = await scryptHash(password, Buffer.from(salt, 'base64'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// Playback token: <expiry>.<v|p>.<signature>. "p" marks a dashboard preview,
// which is left out of the viewer numbers.
export function playbackToken(streamId: string, version: number, expires: number, preview = false): string {
  const body = `${expires}.${preview ? 'p' : 'v'}`
  return `${body}.${sign(playbackSigning, `${streamId}.${version}.${body}`)}`
}

export function checkPlaybackToken(
  token: string, streamId: string, version: number, now = Date.now(),
): { preview: boolean } | null {
  const [expires = '', kind = '', signature = ''] = token.split('.')
  if (!safeEqual(signature, sign(playbackSigning, `${streamId}.${version}.${expires}.${kind}`))) return null
  if (Number(expires) * 1000 <= now) return null
  return { preview: kind === 'p' }
}

/** Value of the Castnody-Signature header. The time is signed too, so receivers can refuse old requests. */
export function signWebhook(secret: string, body: string, timestamp: number): string {
  return `t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
}

// Viewer session ids are signed so that made-up ids can't inflate the count.
export function newSessionId(streamId: string): string {
  const id = randomSecret(12)
  return `${id}.${sign(sessionSigning, `${streamId}.${id}`).slice(0, 22)}`
}

export function validSessionId(sid: string, streamId: string): boolean {
  const [id = '', signature = ''] = sid.split('.')
  return safeEqual(signature, sign(sessionSigning, `${streamId}.${id}`).slice(0, 22))
}
