
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'

import dotenv from 'dotenv'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

import {
  assertStagingEnvironment,
  assertStagingOperationApproved,
} from './staging-config.mjs'

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)

const executionMigrationApproved =
  process.env.STAGING_MIGRATIONS_APPROVED === 'true'

const loaded = dotenv.config({
  path: path.join(root, '.env.staging.local'),
  override: true,
})

if (loaded.error) {
  throw new Error(
    'Unable to load .env.staging.local.',
  )
}

if (executionMigrationApproved) {
  process.env.STAGING_MIGRATIONS_APPROVED = 'true'
}

const { stagingRef } = assertStagingEnvironment(
  process.env,
)

assertStagingOperationApproved(
  process.env,
  'migrate',
  process.argv.slice(2),
)

const databaseUrl = new URL(
  process.env.DATABASE_URL,
)

const isDirectStagingEndpoint =
  databaseUrl.hostname ===
    `db.${stagingRef}.supabase.co` &&
  databaseUrl.username === 'postgres'

const isStagingPoolerEndpoint =
  databaseUrl.hostname ===
    'aws-0-ap-south-1.pooler.supabase.com' &&
  databaseUrl.username ===
    `postgres.${stagingRef}`

if (
  !isDirectStagingEndpoint &&
  !isStagingPoolerEndpoint
) {
  throw new Error(
    'Migration refused: database endpoint is not the approved staging project.',
  )
}

databaseUrl.searchParams.delete('sslmode')

const stagingCa = await readFile(
  path.join(
    root,
    'cert',
    'supabase-staging-ca.crt',
  ),
  'utf8',
)

const pool = new Pool({
  connectionString: databaseUrl.toString(),
  max: 1,
  connectionTimeoutMillis: 10000,
  ssl: {
    ca: stagingCa,
    rejectUnauthorized: true,
  },
})

const db = drizzle(pool)

try {
  console.log(
    `Starting migrations for staging project: ${stagingRef}`,
  )

  await migrate(db, {
    migrationsFolder: path.join(root, 'drizzle'),
  })

  console.log(
    'Migration execution completed.',
  )
} catch (error) {
  console.error('MIGRATION FAILED')

  console.error(
    error instanceof Error
      ? error.message
      : 'Unknown migration error.',
  )

  process.exitCode = 1
} finally {
  await pool.end()
  console.log('Database connection closed.')
}
