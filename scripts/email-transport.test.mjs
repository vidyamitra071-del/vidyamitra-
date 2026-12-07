import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  resolveEmailProviderConfig,
  sendEmailWithAdapters,
} from '../lib/email/email-core.ts'

const message = {
  to: ['learner@example.test'],
  subject: 'Test only',
  text: 'Mock delivery',
  html: '<p>Mock delivery</p>',
}

function adapters(overrides = {}) {
  return {
    gmail: async () => ({ ok: true }),
    resend: async () => ({ ok: true }),
    ...overrides,
  }
}

test('staging requires an explicit provider and complete Gmail configuration', () => {
  assert.deepEqual(resolveEmailProviderConfig({ APP_ENV: 'staging' }), {
    ok: false,
    reason: 'provider-not-selected',
  })
  assert.deepEqual(resolveEmailProviderConfig({
    APP_ENV: 'staging',
    EMAIL_PROVIDER: 'gmail',
    GMAIL_SMTP_USER: 'sender@example.test',
  }), {
    ok: false,
    reason: 'missing-configuration',
  })
})

test('Gmail is staging-only and non-staging keeps the existing Resend default', () => {
  assert.deepEqual(resolveEmailProviderConfig({
    APP_ENV: 'production',
    EMAIL_PROVIDER: 'gmail',
    GMAIL_SMTP_USER: 'sender@example.test',
    GMAIL_SMTP_APP_PASSWORD: 'mock-password',
    GMAIL_FROM_EMAIL: 'sender@example.test',
  }), { ok: false, reason: 'gmail-staging-only' })

  const result = resolveEmailProviderConfig({
    APP_ENV: 'production',
    RESEND_API_KEY: 'mock-key',
    RESEND_FROM_EMAIL: 'VidyaMitra <no-reply@example.test>',
  })
  assert.equal(result.ok, true)
  if (result.ok) assert.equal(result.config.provider, 'resend')
})

test('Gmail configuration normalizes copied App Password whitespace', () => {
  const result = resolveEmailProviderConfig({
    APP_ENV: 'staging',
    EMAIL_PROVIDER: 'gmail',
    GMAIL_SMTP_USER: ' sender@example.test ',
    GMAIL_SMTP_APP_PASSWORD: 'mock pass word',
    GMAIL_FROM_EMAIL: ' sender@example.test ',
  })
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.deepEqual(result.config, {
      provider: 'gmail',
      user: 'sender@example.test',
      appPassword: 'mockpassword',
      from: 'sender@example.test',
    })
  }
})

test('the configured adapter sends successfully without a real email provider', async () => {
  const resolved = resolveEmailProviderConfig({
    APP_ENV: 'staging',
    EMAIL_PROVIDER: 'gmail',
    GMAIL_SMTP_USER: 'sender@example.test',
    GMAIL_SMTP_APP_PASSWORD: 'mock-password',
    GMAIL_FROM_EMAIL: 'sender@example.test',
  })
  assert.equal(resolved.ok, true)
  if (!resolved.ok) return

  let sentMessage
  const result = await sendEmailWithAdapters(resolved.config, message, adapters({
    gmail: async (_config, sent) => {
      sentMessage = sent
      return { ok: true }
    },
  }))
  assert.deepEqual(result, { ok: true, provider: 'gmail' })
  assert.deepEqual(sentMessage, message)
})

test('provider rejection returns only a safe status result', async () => {
  const config = {
    provider: 'gmail',
    user: 'sender@example.test',
    appPassword: 'mock-password',
    from: 'sender@example.test',
  }
  const result = await sendEmailWithAdapters(config, message, adapters({
    gmail: async () => ({ ok: false, providerStatus: 550 }),
  }))
  assert.deepEqual(result, {
    ok: false,
    provider: 'gmail',
    reason: 'provider-rejected',
    providerStatus: 550,
  })
})

test('timeouts are classified without exposing provider error details', async () => {
  const config = {
    provider: 'gmail',
    user: 'sender@example.test',
    appPassword: 'mock-password',
    from: 'sender@example.test',
  }
  const result = await sendEmailWithAdapters(config, message, adapters({
    gmail: async () => {
      const error = new Error('private OTP 123456 and app password')
      error.code = 'ETIMEDOUT'
      throw error
    },
  }))
  assert.deepEqual(result, { ok: false, provider: 'gmail', reason: 'timeout' })
  assert.equal(JSON.stringify(result).includes('123456'), false)
  assert.equal(JSON.stringify(result).includes('app password'), false)
})

test('unexpected provider errors are returned as safe transport failures', async () => {
  const config = {
    provider: 'gmail',
    user: 'sender@example.test',
    appPassword: 'mock-password',
    from: 'sender@example.test',
  }
  const result = await sendEmailWithAdapters(config, message, adapters({
    gmail: async () => {
      throw new Error('private recipient and message contents')
    },
  }))
  assert.deepEqual(result, { ok: false, provider: 'gmail', reason: 'transport-error' })
  assert.equal(JSON.stringify(result).includes('private'), false)
})

test('the Gmail SMTP transport is server-only and configures TLS and bounded timeouts', async () => {
  const source = await readFile(new URL('../lib/email/transport.ts', import.meta.url), 'utf8')
  assert.match(source, /import 'server-only'/)
  assert.match(source, /host: 'smtp\.gmail\.com'/)
  assert.match(source, /port: 465/)
  assert.match(source, /secure: true/)
  assert.match(source, /connectionTimeout: smtpTimeoutMs/)
  assert.match(source, /greetingTimeout: smtpTimeoutMs/)
  assert.match(source, /socketTimeout: smtpTimeoutMs/)
})
