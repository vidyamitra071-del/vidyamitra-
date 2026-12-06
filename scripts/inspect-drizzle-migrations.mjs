import { readMigrationFiles } from 'drizzle-orm/migrator'

const migrations = readMigrationFiles({
  migrationsFolder: './drizzle',
})

console.log('Detected migration count:', migrations.length)

for (const migration of migrations) {
  console.log({
    hash: migration.hash,
    timestamp: migration.folderMillis,
    statementCount: migration.sql.length,
  })
}