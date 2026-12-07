import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const preloadPath = path.resolve('scripts/staging-env-preload.cjs')
const nextEnvPath = require.resolve('@next/env')

function runNode(cwd, appEnv, script) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd,
    env: {
      ...process.env,
      APP_ENV: appEnv,
      NODE_OPTIONS: `--require="${preloadPath.replace(/\\/g, '\\\\')}"`,
    },
    encoding: 'utf8',
  })
}

test('staging Next.js processes cannot load .env.local without modifying it', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'vidyamitra-staging-env-'))
  const envFile = path.join(directory, '.env.local')

  try {
    writeFileSync(envFile, 'TEST_LOCAL_VALUE=must-not-load\n')
    const result = runNode(directory, 'staging', `
      process.env.NODE_ENV = 'development'
      const { loadedEnvFiles } = require(${JSON.stringify(nextEnvPath)}).loadEnvConfig(
        process.cwd(),
        true,
        console,
      )
      if (loadedEnvFiles.some((file) => file.path === '.env.local')) process.exit(2)
      if (process.env.TEST_LOCAL_VALUE) process.exit(3)
    `)

    assert.equal(result.status, 0, result.stderr)
    assert.equal(existsSync(envFile), true)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('the staging guard leaves .env.local access unchanged outside staging', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'vidyamitra-nonstaging-env-'))
  const envFile = path.join(directory, '.env.local')

  try {
    writeFileSync(envFile, 'TEST_LOCAL_VALUE=available\n')
    const result = runNode(directory, 'production', `
      process.env.NODE_ENV = 'development'
      const { loadedEnvFiles } = require(${JSON.stringify(nextEnvPath)}).loadEnvConfig(
        process.cwd(),
        true,
        console,
      )
      if (!loadedEnvFiles.some((file) => file.path === '.env.local')) process.exit(2)
      if (process.env.TEST_LOCAL_VALUE !== 'available') process.exit(3)
    `)

    assert.equal(result.status, 0, result.stderr)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
