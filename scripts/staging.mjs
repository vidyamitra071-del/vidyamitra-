
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { Client } from 'pg'

import {
  assertStagingEnvironment,
  assertStagingOperationApproved,
} from './staging-config.mjs'

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)

const envPath = path.join(root, '.env.staging.local')

async function preflight() {
  const databaseUrl = new URL(process.env.DATABASE_URL)
  databaseUrl.searchParams.delete('sslmode')

  const stagingCa = await readFile(
    path.join(root, 'cert', 'supabase-staging-ca.crt'),
    'utf8',
  )

  const client = new Client({
    connectionString: databaseUrl.toString(),
    ssl: {
      ca: stagingCa,
      rejectUnauthorized: true,
    },
    connectionTimeoutMillis: 10000,
  })

  let transactionStarted = false

  try {
    await client.connect()

    await client.query('BEGIN READ ONLY')
    transactionStarted = true

    const journal = JSON.parse(
      await readFile(
        path.join(root, 'drizzle', 'meta', '_journal.json'),
        'utf8',
      ),
    )

    if (!Array.isArray(journal.entries)) {
      throw new Error('Invalid Drizzle migration journal.')
    }

    const migrationTable = await client.query(
      "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists",
    )

    let migrationCount = 0
    let verificationMigrationApplied = false
    let migrationHistoryOrdered = false
    let latestMigrationApplied = false

    if (migrationTable.rows[0].exists) {
      const migrations = await client.query(`
        SELECT created_at
        FROM drizzle.__drizzle_migrations
        ORDER BY created_at ASC
      `)

      const appliedTimestamps = migrations.rows.map(
        (row) => Number(row.created_at),
      )

      const expectedTimestamps = journal.entries.map(
        (entry) => Number(entry.when),
      )

      migrationCount = appliedTimestamps.length

      const validTimestamps =
        appliedTimestamps.every(Number.isFinite) &&
        expectedTimestamps.every(Number.isFinite)

      migrationHistoryOrdered =
        validTimestamps &&
        appliedTimestamps.length <= expectedTimestamps.length &&
        appliedTimestamps.every(
          (timestamp, index) =>
            timestamp === expectedTimestamps[index],
        )

      const latestTimestamp = expectedTimestamps.at(-1)

      latestMigrationApplied =
        latestTimestamp !== undefined &&
        appliedTimestamps.includes(latestTimestamp)

      const verificationEntry = journal.entries.find(
        (entry) => entry.tag === '0008_tutor_verification',
      )

      if (verificationEntry) {
        verificationMigrationApplied =
          appliedTimestamps.includes(Number(verificationEntry.when))
      }
    }

    const columns = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'tutor_profiles'
        AND column_name IN (
          'verification_status',
          'verification_reason',
          'verification_reviewed_by',
          'verification_reviewed_at'
        )
    `)

    const triggers = await client.query(`
      SELECT
        BOOL_OR(
          t.tgname = 'protect_tutor_verification_changes'
        ) AS protects_decisions,

        BOOL_OR(
          t.tgname = 'prevent_unverified_tutor_publication'
        ) AS protects_publication

      FROM pg_trigger AS t
      JOIN pg_class AS c
        ON c.oid = t.tgrelid
      JOIN pg_namespace AS n
        ON n.oid = c.relnamespace

      WHERE n.nspname = 'public'
        AND c.relname = 'tutor_profiles'
        AND NOT t.tgisinternal
    `)

    const profilesTable = await client.query(
      "SELECT to_regclass('public.profiles') IS NOT NULL AS exists",
    )

    const roleIdentityTables = await client.query(`
      SELECT
        to_regclass('public.learners') IS NOT NULL AS learners_exist,
        to_regclass('public.tutors') IS NOT NULL AS tutors_exist
    `)
    const roleIdentityTablesPresent =
      roleIdentityTables.rows[0].learners_exist &&
      roleIdentityTables.rows[0].tutors_exist
    let roleIdentityMappingConsistent = false

    if (roleIdentityTablesPresent && profilesTable.rows[0].exists) {
      const identityMapping = await client.query(`
        SELECT NOT EXISTS (
          SELECT 1
          FROM public.profiles AS profile
          LEFT JOIN public.learners AS learner
            ON learner.user_id = profile.id
          LEFT JOIN public.tutors AS tutor
            ON tutor.user_id = profile.id
          WHERE
            (profile.role = 'learner'
              AND (learner.user_id IS NULL OR tutor.user_id IS NOT NULL))
            OR (profile.role = 'tutor'
              AND (tutor.user_id IS NULL OR learner.user_id IS NOT NULL))
            OR (profile.role = 'admin'
              AND (learner.user_id IS NOT NULL OR tutor.user_id IS NOT NULL))
        ) AS consistent
      `)
      roleIdentityMappingConsistent = identityMapping.rows[0].consistent
    }

    let designatedAdminActive = false

    if (profilesTable.rows[0].exists) {
      const designatedAdmin = await client.query(`
        SELECT EXISTS (
          SELECT 1
          FROM auth.users AS u
          JOIN public.profiles AS p
            ON p.id = u.id
          WHERE lower(u.email) = 'vidyamitra071@gmail.com'
            AND p.role = 'admin'
            AND p.account_status = 'active'
        ) AS exists
      `)

      designatedAdminActive =
        designatedAdmin.rows[0].exists
    }

    const viewExists = await client.query(
      "SELECT to_regclass('public.public_tutor_profiles') IS NOT NULL AS exists",
    )

    let publicViewChecks = false

    if (viewExists.rows[0].exists) {
      const view = await client.query(`
        SELECT pg_get_viewdef(
          'public.public_tutor_profiles'::regclass,
          true
        ) AS definition
      `)

      const definition = String(
        view.rows[0].definition,
      ).toLowerCase()

      const publicationFunction = await client.query(`
        SELECT pg_get_functiondef(
          'public.prevent_unverified_tutor_publication()'::regprocedure
        ) AS definition
      `)

      const publicationDefinition = String(
        publicationFunction.rows[0].definition,
      ).toLowerCase()

      publicViewChecks =
        definition.includes('verification_status') &&
        definition.includes('profilepublished') &&
        definition.includes('account_status') &&
        publicationDefinition.includes('approved')
    }

    console.log(
      JSON.stringify(
        {
          databaseReachable: true,
          migrationCount,
          migrationHistoryOrdered,
          latestMigrationApplied,
          verificationMigrationApplied,
          verificationColumns:
            columns.rows[0].count === 4,
          verificationTrigger: Boolean(
            triggers.rows[0].protects_decisions,
          ),
          publicationTrigger: Boolean(
            triggers.rows[0].protects_publication,
          ),
          roleIdentityTablesPresent,
          roleIdentityMappingConsistent,
          designatedAdminActive,
          publicViewChecksEligibilityAndCertificates:
            publicViewChecks,
        },
        null,
        2,
      ),
    )

    await client.query('ROLLBACK')
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }

    const errorCode =
      error &&
      typeof error === 'object' &&
      'code' in error
        ? error.code
        : error instanceof Error
          ? error.name
          : 'unknown error'

    const errorMessage =
      error instanceof Error
        ? error.message
        : String(error)

    throw new Error(
      `Staging preflight failed (${errorCode}): ${errorMessage}`,
    )
  } finally {
    await client.end()
  }
}

function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: 'inherit',
    })

    child.once('error', (error) => {
      reject(
        new Error(
          `Unable to start staging command (${error.name}).`,
        ),
      )
    })

    child.once('exit', (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(
          new Error(
            `Staging command exited with status ${code ?? 'unknown'}.`,
          ),
        )
      }
    })
  })
}

async function main() {
  const executionMigrationApproved =
    process.env.STAGING_MIGRATIONS_APPROVED === 'true'
  const executionAdminApproved =
    process.env.STAGING_ADMIN_BOOTSTRAP_APPROVED === 'true'

  const loaded = dotenv.config({
    path: envPath,
    override: true,
  })

  if (loaded.error) {
    throw new Error(
      'Missing .env.staging.local. Configure an isolated staging project.',
    )
  }

  if (executionMigrationApproved) {
    process.env.STAGING_MIGRATIONS_APPROVED = 'true'
  }
  if (executionAdminApproved) {
    process.env.STAGING_ADMIN_BOOTSTRAP_APPROVED = 'true'
  }

  const { stagingRef } = assertStagingEnvironment(
    process.env,
  )

  const [operation, ...args] = process.argv.slice(2)

  if (operation === 'validate') {
    console.log(
      `Staging environment checks passed for ${stagingRef}. No connection or writes were made.`,
    )
    return
  }

  if (operation === 'preflight') {
    await preflight()
    return
  }

  if (
    operation === 'migrate' ||
    operation === 'bootstrap-admin'
  ) {
    assertStagingOperationApproved(
      process.env,
      operation,
      args,
    )

    const script =
      operation === 'migrate'
        ? 'run-migrations.mjs'
        : 'bootstrap-admin.mjs'

    await run(
      process.execPath,
      [
        path.join(root, 'scripts', script),
        ...args,
      ],
    )

    return
  }

  const nextCli = path.join(
    root,
    'node_modules',
    'next',
    'dist',
    'bin',
    'next',
  )

  const nextArgs =
    operation === 'dev'
      ? ['dev', '--port', '3001', ...args]
      : operation === 'start'
        ? ['start', '--port', '3001', ...args]
        : operation === 'build'
          ? ['build', ...args]
          : null

  if (!nextArgs) {
    throw new Error(
      'Choose validate, preflight, dev, build, start, migrate, or bootstrap-admin.',
    )
  }

  await run(process.execPath, [
    nextCli,
    ...nextArgs,
  ], {
    ...process.env,
    NEXT_DIST_DIR: '.next-staging',
    NODE_OPTIONS: [
      process.env.NODE_OPTIONS,
      `--require="${path.join(root, 'scripts', 'staging-env-preload.cjs').replace(/\\/g, '\\\\')}"`,
    ].filter(Boolean).join(' '),
  })
}

main().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Staging command failed.',
  )

  process.exitCode = 1
})
