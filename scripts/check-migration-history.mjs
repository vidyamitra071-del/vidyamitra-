
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { Client } from 'pg'
import { assertStagingEnvironment } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loaded = dotenv.config({ path: path.join(root, '.env.staging.local'), override: true })
if (loaded.error) throw new Error('Unable to load .env.staging.local.')
assertStagingEnvironment(process.env)

const client = new Client({
  connectionString: process.env.DATABASE_URL,
})

await client.connect()

try {
  const history = await client.query(`
    SELECT to_regclass('drizzle.__drizzle_migrations') AS migration_table
  `)

  console.log('\nMigration history table:')
  console.log(history.rows[0].migration_table)

  if (history.rows[0].migration_table) {
    const migrations = await client.query(`
      SELECT id, hash, created_at
      FROM drizzle.__drizzle_migrations
      ORDER BY created_at
    `)

    console.log('\nApplied migrations:')
    console.table(migrations.rows)
  }

  const tables = await client.query(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `)

  console.log('\nPublic tables:')
  console.table(tables.rows)
} finally {
  await client.end()
}
