
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { Client } from 'pg'
import { assertStagingEnvironment } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loaded = dotenv.config({ path: path.join(root, '.env.staging.local'), override: true })
if (loaded.error) throw new Error('Unable to load .env.staging.local.')
assertStagingEnvironment(process.env)

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL is missing.')
}

const url = new URL(connectionString)

console.log('Connection target:')
console.log({
  host: url.hostname,
  port: url.port,
  database: url.pathname.slice(1),
  username: url.username,
})

const client = new Client({ connectionString })

await client.connect()

try {
  const result = await client.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      session_user AS session_user,
      inet_server_addr()::text AS server_address,
      inet_server_port() AS server_port,
      current_schema() AS current_schema,
      current_setting('search_path') AS search_path
  `)

  console.log('\nConnected database identity:')
  console.table(result.rows)

  const history = await client.query(`
    SELECT COUNT(*)::int AS migration_count
    FROM drizzle.__drizzle_migrations
  `)

  console.log('\nRecorded migration count:')
  console.log(history.rows[0].migration_count)
} finally {
  await client.end()
}
