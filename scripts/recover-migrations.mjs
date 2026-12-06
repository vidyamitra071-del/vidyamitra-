
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { assertStagingEnvironment, assertStagingOperationApproved } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loaded = dotenv.config({ path: path.join(root, '.env.staging.local'), override: true })
if (loaded.error) throw new Error('Unable to load .env.staging.local.')
assertStagingEnvironment(process.env)
assertStagingOperationApproved(process.env, 'migrate', process.argv.slice(2))

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing.')
}

const migrations = readMigrationFiles({
  migrationsFolder: './drizzle',
})

if (migrations.length !== 7) {
  throw new Error(`Expected 7 migrations, found ${migrations.length}.`)
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 10000,
})

const db = drizzle(pool)

const expectedTables = [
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
  console.log('\nChecking existing database state...')

  const historyTable = await pool.query(`
    SELECT to_regclass('drizzle.__drizzle_migrations') AS name
  `)

  if (!historyTable.rows[0].name) {
    throw new Error('Migration history table does not exist.')
  }

  const history = await pool.query(`
    SELECT id, hash, created_at
    FROM drizzle.__drizzle_migrations
  `)

  if (history.rows.length !== 0) {
    throw new Error(
      'Migration history is not empty. Recovery stopped.'
    )
  }

  const tables = await pool.query(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `)

  const actualTables = tables.rows.map(row => row.tablename)

  if (
    JSON.stringify(actualTables) !==
    JSON.stringify(expectedTables)
  ) {
    throw new Error(
      'Existing public tables do not match the expected baseline.'
    )
  }

  const rls = await pool.query(`
    SELECT c.relname, c.relrowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
  `)

  if (
    rls.rows.length !== 15 ||
    rls.rows.some(row => !row.relrowsecurity)
  ) {
    throw new Error('Baseline RLS verification failed.')
  }

  const functions = await pool.query(`
    SELECT p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  `)

  if (functions.rows.length !== 12) {
    throw new Error('Expected 12 application functions.')
  }

  const triggers = await pool.query(`
    SELECT t.tgname
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND n.nspname IN ('public', 'auth')
  `)

  if (triggers.rows.length !== 10) {
    throw new Error('Expected 10 application triggers.')
  }

  const policies = await pool.query(`
    SELECT policyname
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
  `)

  if (policies.rows.length !== 38) {
    throw new Error('Expected 38 baseline RLS policies.')
  }

  const view = await pool.query(`
    SELECT to_regclass('public.public_tutor_profiles') AS name
  `)

  if (!view.rows[0].name) {
    throw new Error('Public tutor view is missing.')
  }

  const buckets = await pool.query(`
    SELECT id, public
    FROM storage.buckets
    WHERE id IN ('certificates', 'report-evidence')
    ORDER BY id
  `)

  if (
    buckets.rows.length !== 2 ||
    buckets.rows.some(row => row.public !== false)
  ) {
    throw new Error('Private Storage bucket verification failed.')
  }

  console.log('Baseline verification passed.')

  console.log('\nStarting transactional recovery...')

  await db.transaction(async tx => {
    // Restore history for migrations already committed
    // during the earlier baseline execution.
    for (let i = 0; i < 5; i++) {
      const migration = migrations[i]

      await tx.execute(sql`
        INSERT INTO drizzle.__drizzle_migrations
          ("hash", "created_at")
        VALUES
          (${migration.hash}, ${migration.folderMillis})
      `)

      console.log(`Migration ${i} history restored.`)
    }

    // Apply remaining migrations through Drizzle,
    // removing leading whitespace from each statement.
    for (let i = 5; i < migrations.length; i++) {
      const migration = migrations[i]

      console.log(`\nApplying migration ${i}...`)

      for (let j = 0; j < migration.sql.length; j++) {
        const statement = migration.sql[j].trimStart()

        if (!statement.trim()) continue

        await tx.execute(sql.raw(statement))
        console.log(`Statement ${j} passed.`)
      }

      await tx.execute(sql`
        INSERT INTO drizzle.__drizzle_migrations
          ("hash", "created_at")
        VALUES
          (${migration.hash}, ${migration.folderMillis})
      `)

      console.log(`Migration ${i} recorded.`)
    }
  })

  console.log('\nRECOVERY COMMITTED SUCCESSFULLY.')
} catch (error) {
  console.error('\nRECOVERY FAILED.')
  console.error(error)
  process.exitCode = 1
} finally {
  await pool.end()
  console.log('Database connection closed.')
}
