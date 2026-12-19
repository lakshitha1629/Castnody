import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { config } from './config.ts'

// Byte counters are bigint. They stay far below 2^53, so plain numbers are fine.
pg.types.setTypeParser(pg.types.builtins.INT8, Number)

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 2000 })
pool.on('error', (err) => console.error('idle database connection failed:', err.message))

export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query<T>(sql, params)).rows
}

export async function migrate(): Promise<void> {
  const dir = new URL('../migrations/', import.meta.url)
  const client = await pool.connect()
  try {
    await client.query('select pg_advisory_lock(7261)')
    await client.query('create table if not exists migrations (name text primary key, at timestamptz default now())')
    const done = new Set((await client.query('select name from migrations')).rows.map((r) => r.name))
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue
      await client.query('begin')
      try {
        await client.query(await readFile(new URL(name, dir), 'utf8'))
        await client.query('insert into migrations (name) values ($1)', [name])
        await client.query('commit')
      } catch (err) {
        await client.query('rollback')
        throw err
      }
      console.log(`applied migration ${name}`)
    }
  } finally {
    // closing the connection also drops the advisory lock
    client.release(true)
  }
}

export type Level = 'info' | 'warn' | 'error'

export async function logEvent(
  streamId: string | null, level: Level, message: string, actor: string | null = null,
): Promise<void> {
  await query('insert into events (stream_id, level, message, actor) values ($1, $2, $3, $4)',
    [streamId, level, message, actor])
}
