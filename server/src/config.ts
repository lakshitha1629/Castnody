function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

function int(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number, got "${raw}"`)
  return value
}

const trimSlash = (url: string) => url.replace(/\/+$/, '')

export const config = {
  databaseUrl: required('DATABASE_URL'),
  appSecret: required('APP_SECRET'),
  engineSecret: required('ENGINE_SECRET'),
  publicUrl: trimSlash(process.env.PUBLIC_URL || 'http://localhost:8080'),
  playbackUrl: trimSlash(process.env.PLAYBACK_URL || process.env.PUBLIC_URL || 'http://localhost:8080'),
  rtmpUrl: trimSlash(process.env.RTMP_URL || 'rtmp://localhost/live'),
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  engineApi: process.env.ENGINE_API || 'http://engine:9997',
  engineHls: process.env.ENGINE_HLS || 'http://engine:8888',
  playerOrigins: (process.env.PLAYER_ORIGINS || '*').split(',').map((o) => o.trim()).filter(Boolean),
  viewerWindowSeconds: int('VIEWER_WINDOW_SECONDS', 30),
  metricsRetentionDays: int('METRICS_RETENTION_DAYS', 90),
  eventsRetentionDays: int('EVENTS_RETENTION_DAYS', 30),
}

if (config.appSecret.length < 32) throw new Error('APP_SECRET must be at least 32 characters')
