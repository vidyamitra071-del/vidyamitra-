
import pkg from '@next/env'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

const { loadEnvConfig } = pkg
loadEnvConfig(process.cwd())

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing.')
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 10000,
})

const db = drizzle(pool)

try {
  console.log('Starting Drizzle ORM migrations...')

  await migrate(db, {
    migrationsFolder: './drizzle',
  })

  console.log('Migration execution completed.')
} catch (error) {
  console.error('MIGRATION FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await pool.end()
  console.log('Database connection closed.')
}
