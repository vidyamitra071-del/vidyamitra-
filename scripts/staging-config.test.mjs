
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import {
  assertStagingEnvironment,
  assertStagingOperationApproved,
} from './staging-config.mjs'

const stagingRef = 'stagingref1234567890'
const productionRef = 'productionref1234567'

function createTestJwt(ref, role) {
  const header = Buffer.from(
    JSON.stringify({
      alg: 'HS256',
      typ: 'JWT',
    }),
  ).toString('base64url')

  const payload = Buffer.from(
    JSON.stringify({
      iss: 'supabase',
      ref,
      role,
      aud: 'authenticated',
      iat: 1795800000,
      exp: 1827336000,
    }),
  ).toString('base64url')

  // Test-only signature. These tests validate claims, not signatures.
  return `${header}.${payload}.test-signature`
}

function validEnvironment(overrides = {}) {
  return {
    APP_ENV: 'staging',
    STAGING_SUPABASE_PROJECT_REF: stagingRef,
    PRODUCTION_SUPABASE_PROJECT_REF: productionRef,
    NEXT_PUBLIC_SUPABASE_URL:
      `https://${stagingRef}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      createTestJwt(stagingRef, 'anon'),
    SUPABASE_SERVICE_ROLE_KEY:
      createTestJwt(stagingRef, 'service_role'),
    DATABASE_URL:
      `postgresql://postgres:test@db.${stagingRef}.supabase.co:5432/postgres?sslmode=require`,
    CONTACT_HASH_SECRET: 'test-contact-hash-secret',
    ADMIN_EMAIL: 'vidyamitra071@gmail.com',
    ADMIN_PASSWORD: 'staging-only-test-password',
    ...overrides,
  }
}

test('accepts staging credentials whose project references and roles match', () => {
  assert.deepEqual(
    assertStagingEnvironment(validEnvironment()),
    { stagingRef },
  )
})

test('rejects a staging project ref that matches production', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          PRODUCTION_SUPABASE_PROJECT_REF: stagingRef,
        }),
      ),
    /different from the production project/,
  )
})

test('rejects database endpoints that do not match the configured staging project', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          DATABASE_URL:
            `postgresql://test:test@db.${productionRef}.supabase.co:5432/postgres?sslmode=require`,
        }),
      ),
    /DATABASE_URL must use the staging project/,
  )
})

test('rejects an anon key belonging to production', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          NEXT_PUBLIC_SUPABASE_ANON_KEY:
            createTestJwt(productionRef, 'anon'),
        }),
      ),
    /does not belong to the configured staging project/,
  )
})

test('rejects a service-role key belonging to production', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          SUPABASE_SERVICE_ROLE_KEY:
            createTestJwt(productionRef, 'service_role'),
        }),
      ),
    /does not belong to the configured staging project/,
  )
})

test('rejects incorrect JWT roles', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          NEXT_PUBLIC_SUPABASE_ANON_KEY:
            createTestJwt(stagingRef, 'service_role'),
        }),
      ),
    /unexpected role/,
  )
})

test('rejects malformed Supabase JWTs', () => {
  assert.throws(
    () =>
      assertStagingEnvironment(
        validEnvironment({
          NEXT_PUBLIC_SUPABASE_ANON_KEY: 'invalid-key',
        }),
      ),
    /valid Supabase JWT/,
  )
})

test('requires a separate explicit confirmation for staging migrations and Admin bootstrap', () => {
  const env = validEnvironment({
    STAGING_MIGRATIONS_APPROVED: 'true',
    STAGING_ADMIN_BOOTSTRAP_APPROVED: 'true',
  })

  assert.throws(
    () => assertStagingOperationApproved(env, 'migrate', []),
    /--confirm/,
  )

  assert.throws(
    () => assertStagingOperationApproved(env, 'bootstrap-admin', []),
    /--confirm/,
  )

  assert.doesNotThrow(
    () =>
      assertStagingOperationApproved(
        env,
        'migrate',
        ['--confirm'],
      ),
  )

  assert.doesNotThrow(
    () =>
      assertStagingOperationApproved(
        env,
        'bootstrap-admin',
        ['--confirm'],
      ),
  )
})

test('documents the production-targeting default environment and verifies staging override loading', async () => {
  const [documentation, runner] = await Promise.all([
    readFile(new URL('../docs/authentication-configuration.md', import.meta.url), 'utf8'),
    readFile(new URL('./staging.mjs', import.meta.url), 'utf8'),
  ])

  assert.match(documentation, /\.env\.local` points to the production Supabase project/)
  assert.match(documentation, /Do not run `npm run dev`/)
  assert.match(documentation, /`gaiivbotrzpylgbxzdhi`/)
  assert.match(runner, /path: envPath,\s*override: true/)
  const mainStart = runner.indexOf('async function main()')
  const environmentLoad = runner.indexOf('const loaded = dotenv.config', mainStart)
  const environmentValidation = runner.indexOf('const { stagingRef } = assertStagingEnvironment', mainStart)
  assert.ok(mainStart >= 0 && environmentLoad > mainStart && environmentValidation > environmentLoad)
})
