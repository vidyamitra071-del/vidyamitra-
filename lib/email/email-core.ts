export type EmailProvider = 'gmail' | 'resend'

export type EmailMessage = {
  to: string | string[]
  subject: string
  text: string
  html: string
  idempotencyKey?: string
}

export type GmailEmailProviderConfig = {
  provider: 'gmail'
  user: string
  appPassword: string
  from: string
}

export type ResendEmailProviderConfig = {
  provider: 'resend'
  apiKey: string
  from: string
}

export type EmailProviderConfig = GmailEmailProviderConfig | ResendEmailProviderConfig

export type EmailConfigurationResult =
  | { ok: true; config: EmailProviderConfig }
  | { ok: false; reason: 'provider-not-selected' | 'invalid-provider' | 'gmail-staging-only' | 'missing-configuration' }

export type EmailSendResult =
  | { ok: true; provider: EmailProvider }
  | {
      ok: false
      provider: EmailProvider
      reason: 'provider-rejected' | 'timeout' | 'transport-error'
      providerStatus?: number
    }

export type EmailAdapterResult =
  | { ok: true }
  | { ok: false; providerStatus?: number }

export type EmailAdapters = {
  gmail: (config: GmailEmailProviderConfig, message: EmailMessage) => Promise<EmailAdapterResult>
  resend: (config: ResendEmailProviderConfig, message: EmailMessage) => Promise<EmailAdapterResult>
}

type Environment = Record<string, string | undefined>

function configuredValue(env: Environment, key: string) {
  const value = env[key]?.trim()
  return value || undefined
}

export function resolveEmailProviderConfig(env: Environment): EmailConfigurationResult {
  const selectedProvider = configuredValue(env, 'EMAIL_PROVIDER')?.toLowerCase()
  if (selectedProvider && selectedProvider !== 'gmail' && selectedProvider !== 'resend') {
    return { ok: false, reason: 'invalid-provider' }
  }

  let provider: EmailProvider
  if (env.APP_ENV === 'staging') {
    if (!selectedProvider) return { ok: false, reason: 'provider-not-selected' }
    provider = selectedProvider === 'gmail' ? 'gmail' : 'resend'
  } else {
    if (selectedProvider === 'gmail') return { ok: false, reason: 'gmail-staging-only' }
    provider = 'resend'
  }

  if (provider === 'gmail') {
    const user = configuredValue(env, 'GMAIL_SMTP_USER')
    const appPassword = configuredValue(env, 'GMAIL_SMTP_APP_PASSWORD')?.replace(/\s/g, '')
    const from = configuredValue(env, 'GMAIL_FROM_EMAIL')
    if (!user || !appPassword || !from) {
      return { ok: false, reason: 'missing-configuration' }
    }
    return { ok: true, config: { provider, user, appPassword, from } }
  }

  const apiKey = configuredValue(env, 'RESEND_API_KEY')
  const from = configuredValue(env, 'RESEND_FROM_EMAIL')
  if (!apiKey || !from) return { ok: false, reason: 'missing-configuration' }
  return { ok: true, config: { provider, apiKey, from } }
}

function errorProperty(error: unknown, key: string): unknown {
  if (typeof error !== 'object' || error === null) return undefined
  return (error as Record<string, unknown>)[key]
}

function safeProviderStatus(error: unknown) {
  const status = errorProperty(error, 'responseCode')
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? status
    : undefined
}

function isTimeout(error: unknown) {
  const name = errorProperty(error, 'name')
  const code = errorProperty(error, 'code')
  return name === 'TimeoutError'
    || name === 'AbortError'
    || code === 'ETIMEDOUT'
    || code === 'ESOCKETTIMEDOUT'
}

export async function sendEmailWithAdapters(
  config: EmailProviderConfig,
  message: EmailMessage,
  adapters: EmailAdapters,
): Promise<EmailSendResult> {
  try {
    const result = config.provider === 'gmail'
      ? await adapters.gmail(config, message)
      : await adapters.resend(config, message)

    if (result.ok) return { ok: true, provider: config.provider }
    const providerStatus = result.providerStatus
    return {
      ok: false,
      provider: config.provider,
      reason: providerStatus ? 'provider-rejected' : 'transport-error',
      ...(providerStatus ? { providerStatus } : {}),
    }
  } catch (error) {
    const providerStatus = safeProviderStatus(error)
    return {
      ok: false,
      provider: config.provider,
      reason: isTimeout(error) ? 'timeout' : providerStatus ? 'provider-rejected' : 'transport-error',
      ...(providerStatus ? { providerStatus } : {}),
    }
  }
}
