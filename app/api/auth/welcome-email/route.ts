import { and, eq, lt, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { welcomeEmailDeliveries } from '@/lib/db/schema'
import { getWelcomeEmailDiagnostic, type WelcomeEmailPhase } from '@/lib/auth/welcome-email-diagnostics'
import { getEmailProviderConfiguration, sendEmail } from '@/lib/email/transport'

const staleDeliveryMs = 10 * 60_000

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function POST(request: Request) {
  const user = await getRequestUser(request)
  if (!user) return NextResponse.json({ error: 'Sign in to receive your welcome email.' }, { status: 401 })

  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    return NextResponse.json({ error: 'Submit a valid request.' }, { status: 415 })
  }

  const emailConfiguration = getEmailProviderConfiguration()
  if (!emailConfiguration.ok) {
    console.error('[welcome-email] Email provider is not configured', {
      reason: emailConfiguration.reason,
    })
    return NextResponse.json({ error: 'Welcome email delivery is not configured.' }, { status: 503 })
  }

  let claimed = false
  let phase: WelcomeEmailPhase = 'ledger-insert'
  try {
    const now = new Date()
    phase = 'ledger-insert'
    const [newDelivery] = await db.insert(welcomeEmailDeliveries).values({
      userId: user.id,
      status: 'sending',
      updatedAt: now,
    }).onConflictDoNothing().returning({ userId: welcomeEmailDeliveries.userId })

    let delivery = newDelivery
    if (!delivery) {
      const staleBefore = new Date(now.getTime() - staleDeliveryMs)
      phase = 'ledger-retry-update'
      const [retry] = await db.update(welcomeEmailDeliveries).set({
        status: 'sending',
        updatedAt: now,
        sentAt: null,
      }).where(and(
        eq(welcomeEmailDeliveries.userId, user.id),
        or(
          eq(welcomeEmailDeliveries.status, 'failed'),
          and(
            eq(welcomeEmailDeliveries.status, 'sending'),
            lt(welcomeEmailDeliveries.updatedAt, staleBefore),
          ),
        ),
      )).returning({ userId: welcomeEmailDeliveries.userId })
      delivery = retry
    }

    if (!delivery) {
      return NextResponse.json({ ok: true, alreadyProcessed: true }, { status: 202 })
    }
    claimed = true

    const name = user.name.trim()
    const text = [
      `Hello ${name},`,
      '',
      'Thank you for creating an account with VidyaMitra!',
      '',
      "We're glad to have you as part of our learning community.",
      '',
      "Whether you're here to learn new skills or share your knowledge, we're excited to have you with us.",
      '',
      'Welcome aboard!',
      '',
      'Team VidyaMitra',
    ].join('\n')
    const html = [
      `<p>Hello ${escapeHtml(name)},</p>`,
      '<p>Thank you for creating an account with VidyaMitra!</p>',
      "<p>We're glad to have you as part of our learning community.</p>",
      "<p>Whether you're here to learn new skills or share your knowledge, we're excited to have you with us.</p>",
      '<p>Welcome aboard!</p>',
      '<p>Team VidyaMitra</p>',
    ].join('\n')

    let providerStatus: number | undefined
    let providerFailure: string | undefined
    try {
      phase = 'email-send'
      const result = await sendEmail(emailConfiguration.config, {
        to: [user.email],
        subject: 'Thank You for Joining VidyaMitra!',
        text,
        html,
        idempotencyKey: `vidyamitra-welcome-${user.id}`,
      })
      if (!result.ok) {
        providerStatus = result.providerStatus
        providerFailure = result.reason
        const error = new Error('Email delivery failed.')
        error.name = result.reason === 'timeout' ? 'TimeoutError' : 'EmailProviderError'
        throw error
      }

      const sentAt = new Date()
      phase = 'final-ledger-update'
      await db.update(welcomeEmailDeliveries).set({
        status: 'sent',
        sentAt,
        updatedAt: sentAt,
      }).where(and(
        eq(welcomeEmailDeliveries.userId, user.id),
        eq(welcomeEmailDeliveries.status, 'sending'),
      ))
      return NextResponse.json({ ok: true })
    } catch (error) {
      console.error('[welcome-email] Delivery failed', {
        ...getWelcomeEmailDiagnostic(error, phase),
        provider: emailConfiguration.config.provider,
        failure: providerFailure,
        providerStatus,
      })

      try {
        phase = 'final-ledger-update'
        await db.update(welcomeEmailDeliveries).set({
          status: 'failed',
          updatedAt: new Date(),
        }).where(and(
          eq(welcomeEmailDeliveries.userId, user.id),
          eq(welcomeEmailDeliveries.status, 'sending'),
        ))
      } catch (updateError) {
        console.error('[welcome-email] Failed to record delivery failure', {
          ...getWelcomeEmailDiagnostic(updateError, 'final-ledger-update'),
        })
      }
      return NextResponse.json({ error: 'We could not send your welcome email.' }, { status: 503 })
    }
  } catch (error) {
    console.error('[welcome-email] Request failed', {
      claimed,
      ...getWelcomeEmailDiagnostic(error, phase),
    })
    if (claimed) {
      try {
        phase = 'final-ledger-update'
        await db.update(welcomeEmailDeliveries).set({
          status: 'failed',
          updatedAt: new Date(),
        }).where(and(
          eq(welcomeEmailDeliveries.userId, user.id),
          eq(welcomeEmailDeliveries.status, 'sending'),
        ))
      } catch (updateError) {
        console.error('[welcome-email] Failed to record delivery failure', {
          ...getWelcomeEmailDiagnostic(updateError, 'final-ledger-update'),
        })
      }
    }
    return NextResponse.json({ error: 'We could not send your welcome email.' }, { status: 503 })
  }
}
