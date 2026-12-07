import 'server-only'

import nodemailer from 'nodemailer'
import {
  resolveEmailProviderConfig,
  sendEmailWithAdapters,
  type EmailAdapters,
  type EmailMessage,
  type EmailProviderConfig,
} from './email-core'

const smtpTimeoutMs = 10_000
let gmailTransporter: ReturnType<typeof nodemailer.createTransport> | undefined

function getGmailTransporter(config: Extract<EmailProviderConfig, { provider: 'gmail' }>) {
  if (!gmailTransporter) {
    gmailTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: config.user, pass: config.appPassword },
      connectionTimeout: smtpTimeoutMs,
      greetingTimeout: smtpTimeoutMs,
      socketTimeout: smtpTimeoutMs,
    })
  }
  return gmailTransporter
}

const adapters: EmailAdapters = {
  async gmail(config, message) {
    await getGmailTransporter(config).sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })
    return { ok: true }
  },
  async resend(config, message) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    }
    if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: config.from,
        to: Array.isArray(message.to) ? message.to : [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(smtpTimeoutMs),
    })
    return response.ok ? { ok: true } : { ok: false, providerStatus: response.status }
  },
}

export function getEmailProviderConfiguration() {
  return resolveEmailProviderConfig(process.env)
}

export function sendEmail(config: EmailProviderConfig, message: EmailMessage) {
  return sendEmailWithAdapters(config, message, adapters)
}
