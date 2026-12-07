import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { getWelcomeEmailDiagnostic } from '../lib/auth/welcome-email-diagnostics.ts'

const phases = [
  'ledger-insert',
  'ledger-retry-update',
  'email-send',
  'final-ledger-update',
]

test('diagnostics report each allowed execution phase and safe PostgreSQL metadata', () => {
  for (const phase of phases) {
    const error = new Error('private message with recipient and SQL parameters', {
      cause: Object.assign(new Error('private nested message'), {
        code: '23505',
        constraint: 'welcome_email_deliveries_pkey',
      }),
    })
    const diagnostic = getWelcomeEmailDiagnostic(error, phase)

    assert.deepEqual(diagnostic, {
      phase,
      errorName: 'Error',
      pgCode: '23505',
      constraint: 'welcome_email_deliveries_pkey',
    })
    assert.equal(JSON.stringify(diagnostic).includes('private'), false)
  }
})

test('unsafe or non-PostgreSQL error fields are omitted', () => {
  const error = Object.assign(new Error('do not log this'), {
    code: 'recipient@example.com',
    constraint: 'sensitive value with spaces',
  })
  assert.deepEqual(getWelcomeEmailDiagnostic(error, 'ledger-insert'), {
    phase: 'ledger-insert',
    errorName: 'Error',
    pgCode: undefined,
    constraint: undefined,
  })
})

test('welcome-email route tracks every phase and logs diagnostics in outer and provider catches', async () => {
  const source = (await readFile(new URL('../app/api/auth/welcome-email/route.ts', import.meta.url), 'utf8'))
    .replace(/\r\n/g, '\n')
  for (const phase of phases) assert.ok(source.includes(`'${phase}'`))
  assert.ok(source.includes("console.error('[welcome-email] Request failed'"))
  assert.ok(source.includes('...getWelcomeEmailDiagnostic(error, phase)'))
  assert.ok(source.includes('provider: emailConfiguration.config.provider'))
  assert.ok(source.includes('failure: providerFailure'))
  assert.ok(source.includes('providerStatus'))
  assert.ok(source.includes("phase = 'email-send'"))
  assert.ok(source.includes('idempotencyKey: `vidyamitra-welcome-${user.id}`'))
  assert.ok(source.includes('sendEmail(emailConfiguration.config'))
  assert.doesNotMatch(source, /api\.resend\.com\/emails/)
})

test('the shared server transport keeps Resend idempotency support', async () => {
  const source = await readFile(new URL('../lib/email/transport.ts', import.meta.url), 'utf8')
  assert.match(source, /import 'server-only'/)
  assert.match(source, /headers\['Idempotency-Key'\] = message\.idempotencyKey/)
  assert.match(source, /api\.resend\.com\/emails/)
})
