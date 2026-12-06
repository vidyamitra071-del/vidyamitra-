
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { assertStagingEnvironment } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loaded = dotenv.config({ path: path.join(root, '.env.staging.local'), override: true })
if (loaded.error) throw new Error('Unable to load .env.staging.local.')
assertStagingEnvironment(process.env)

const databaseUrl = new URL(process.env.DATABASE_URL)
databaseUrl.searchParams.delete('sslmode')
const stagingCa = await readFile(path.join(root, 'cert', 'supabase-staging-ca.crt'), 'utf8')

const pool = new Pool({
  connectionString: databaseUrl.toString(),
  max: 1,
  connectionTimeoutMillis: 10000,
  ssl: { ca: stagingCa, rejectUnauthorized: true },
})

const tables = [
  'admin_audit_log',
  'contact_settings',
  'contact_submissions',
  'demo_bookings',
  'learner_profiles',
  'messages',
  'profiles',
  'regular_sessions',
  'tutor_availability',
  'tutor_certificates',
  'tutor_favorites',
  'tutor_profiles',
  'tutor_skills',
  'tutor_unavailable_dates',
  'user_reports',
]

try {
  console.log('\n1. Application table-level privileges')

  const grants = await pool.query(`
    SELECT
      grantee,
      table_name,
      privilege_type
    FROM information_schema.role_table_grants
    WHERE table_schema = 'public'
      AND grantee IN ('anon', 'authenticated', 'service_role')
    ORDER BY grantee, table_name, privilege_type
  `)

  console.table(grants.rows)

  console.log('\n2. Service-role column privileges')

  const columnGrants = await pool.query(`
    SELECT
      table_name,
      column_name,
      privilege_type
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND grantee = 'service_role'
    ORDER BY table_name, column_name, privilege_type
  `)

  console.table(columnGrants.rows)

  console.log('\n3. Public tutor view security')

  const view = await pool.query(`
    SELECT
      c.relname AS view_name,
      pg_get_userbyid(c.relowner) AS owner,
      c.reloptions,
      pg_get_viewdef(c.oid, true) AS definition
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'public_tutor_profiles'
      AND c.relkind = 'v'
  `)

  console.dir(view.rows, { depth: null })

  console.log('\n4. Certificate size constraint')

  const constraint = await pool.query(`
    SELECT
      conname,
      pg_get_constraintdef(oid) AS definition,
      convalidated
    FROM pg_constraint
    WHERE conrelid = 'public.tutor_certificates'::regclass
      AND conname = 'tutor_certificates_size_check'
  `)

  console.table(constraint.rows)

  console.log('\n5. Contact submission INSERT privileges')

  const contact = await pool.query(`
    SELECT
      grantee,
      privilege_type
    FROM information_schema.role_table_grants
    WHERE table_schema = 'public'
      AND table_name = 'contact_submissions'
      AND privilege_type = 'INSERT'
    ORDER BY grantee
  `)

  console.table(contact.rows)

  console.log('\n6. Storage bucket limits')

  const buckets = await pool.query(`
    SELECT id, public, file_size_limit, allowed_mime_types
    FROM storage.buckets
    WHERE id IN ('certificates', 'report-evidence')
    ORDER BY id
  `)

  console.table(buckets.rows)

  console.log('\nSecurity inspection completed.')
} catch (error) {
  console.error('\nSECURITY INSPECTION FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await pool.end()
  console.log('Database connection closed.')
}
