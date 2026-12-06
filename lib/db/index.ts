import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

const globalForDatabase = globalThis as unknown as { pool?: Pool }
const databaseUrlValue = process.env.DATABASE_URL
if (!databaseUrlValue) {
  throw new Error('DATABASE_URL is required to connect to the application database.')
}
const databaseUrl = new URL(databaseUrlValue)
databaseUrl.searchParams.delete('sslmode')
const databaseCa = readFileSync(
  resolve(process.cwd(), 'cert', 'supabase-staging-ca.crt'),
  'utf8',
)

export const pool =
  globalForDatabase.pool ??
  new Pool({
    connectionString: databaseUrl.toString(),
    ssl: { ca: databaseCa, rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })

if (process.env.NODE_ENV !== 'production') globalForDatabase.pool = pool

export const db = drizzle(pool, { schema })
