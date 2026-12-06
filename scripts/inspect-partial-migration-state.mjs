
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { assertStagingEnvironment } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loaded = dotenv.config({ path: path.join(root, '.env.staging.local'), override: true })
if (loaded.error) throw new Error('Unable to load .env.staging.local.')
assertStagingEnvironment(process.env)

const databaseUrl = new URL(process.env.DATABASE_URL)
databaseUrl.searchParams.delete('sslmode')
const stagingCa = await readFile(path.join(root, 'cert', 'supabase-staging-ca.crt'), 'utf8')

const client = new Client({
  connectionString: databaseUrl.toString(),
  ssl: { ca: stagingCa, rejectUnauthorized: true },
  connectionTimeoutMillis: 10000,
})

await client.connect()

try {
  console.log('\n1. Migration history')
  const historyTable = await client.query(
    "SELECT to_regclass('drizzle.__drizzle_migrations') AS relation",
  )

  if (historyTable.rows[0].relation) {
    const history = await client.query(`
      SELECT id, hash, created_at
      FROM drizzle.__drizzle_migrations
      ORDER BY created_at
    `)
    console.table(history.rows)
  } else {
    console.log('Drizzle migration history table does not exist.')
  }

  console.log('\n2. RLS status')

  const rls = await client.query(`
    SELECT
      c.relname AS table_name,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
    ORDER BY c.relname
  `)

  console.table(rls.rows)

  console.log('\n3. Application functions')

  const functions = await client.query(`
    SELECT
      p.proname AS function_name,
      n.nspname AS schema_name
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
    ORDER BY p.proname
  `)

  console.table(functions.rows)

  console.log('\n4. Application triggers')

  const triggers = await client.query(`
    SELECT
      n.nspname AS schema_name,
      c.relname AS table_name,
      t.tgname AS trigger_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND n.nspname IN ('public', 'auth')
    ORDER BY n.nspname, c.relname, t.tgname
  `)

  console.table(triggers.rows)

  console.log('\n5. RLS policies')

  const policies = await client.query(`
    SELECT
      schemaname,
      tablename,
      policyname,
      roles,
      cmd
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
    ORDER BY schemaname, tablename, policyname
  `)

  console.table(policies.rows)

  console.log('\n6. Storage buckets')

  const buckets = await client.query(`
    SELECT
      id,
      name,
      public,
      file_size_limit,
      allowed_mime_types
    FROM storage.buckets
    WHERE id IN ('certificates', 'report-evidence')
    ORDER BY id
  `)

  console.table(buckets.rows)

  console.log('\n7. Public tutor view')

  const view = await client.query(`
    SELECT to_regclass('public.public_tutor_profiles') AS view_name
  `)

  console.log(view.rows[0].view_name)
} finally {
  await client.end()
}
