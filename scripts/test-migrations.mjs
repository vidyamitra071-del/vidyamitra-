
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

const migrations = readMigrationFiles({
  migrationsFolder: './drizzle',
})

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
})

const db = drizzle(pool)
const rollbackMarker = 'VIDYAMITRA_ROLLBACK_TEST'

try {
  try {
    await db.transaction(async (tx) => {
      for (let i = 5; i < migrations.length; i++) {
        console.log(`Testing migration ${i}...`)

        for (let j = 0; j < migrations[i].sql.length; j++) {
          const statement = migrations[i].sql[j].trimStart()

          if (!statement.trim()) continue

          try {
            await tx.execute(sql.raw(statement))
          } catch (error) {
            console.error('\nSTATEMENT FAILURE')
            console.error({
              migrationIndex: i,
              statementIndex: j,
              code: error.cause?.code,
              message: error.cause?.message ?? error.message,
            })
            throw error
          }
        }

        console.log(`Migration ${i} passed`)
      }

      // Deliberately throw to force transaction rollback.
      throw new Error(rollbackMarker)
    })
  } catch (error) {
    if (error.message === rollbackMarker) {
      console.log('\nAll remaining migrations passed.')
      console.log('Transaction deliberately rolled back.')
    } else {
      throw error
    }
  }
} catch (error) {
  console.error('\nTEST FAILED')
  console.error(error)
  process.exitCode = 1
} finally {
  await pool.end()
  console.log('Database connection closed.')
}
