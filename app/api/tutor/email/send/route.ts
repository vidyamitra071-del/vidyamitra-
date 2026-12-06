import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { createTutorEmailOtp, hashTutorEmail } from '@/lib/auth/tutor-email-otp'
import { db } from '@/lib/db'
import { tutorEmailVerifications, tutorProfiles } from '@/lib/db/schema'

const resendCooldownMs = 60_000
const otpLifetimeMs = 5 * 60_000

export async function POST(request: Request) {
  const tutor = await requestHasRole(request, 'tutor')
  if (!tutor) return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })

  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from || !process.env.CONTACT_HASH_SECRET) {
    console.error('[tutor-email] Verification is not configured')
    return NextResponse.json({ error: 'Email verification is temporarily unavailable.' }, { status: 503 })
  }

  try {
    const { otp, emailHash, otpHash } = createTutorEmailOtp(tutor.id, tutor.authEmail)
    const now = new Date()
    const reservation = await db.transaction(async (tx) => {
      const [profile] = await tx.select({ userId: tutorProfiles.userId })
        .from(tutorProfiles).where(eq(tutorProfiles.userId, tutor.id)).for('update').limit(1)
      if (!profile) return { kind: 'missing' as const }

      const [previous] = await tx.select().from(tutorEmailVerifications)
        .where(eq(tutorEmailVerifications.userId, tutor.id)).for('update').limit(1)
      if (previous?.verifiedAt && previous.emailHash === emailHash) return { kind: 'verified' as const }
      if (previous && now.getTime() - previous.sentAt.getTime() < resendCooldownMs) {
        return { kind: 'cooldown' as const, retryAfterSeconds: Math.max(1, Math.ceil((resendCooldownMs - (now.getTime() - previous.sentAt.getTime())) / 1000)) }
      }

      await tx.insert(tutorEmailVerifications).values({
        userId: tutor.id,
        emailHash,
        otpHash,
        sentAt: now,
        expiresAt: new Date(now.getTime() + otpLifetimeMs),
        attempts: 0,
        verifiedAt: null,
      }).onConflictDoUpdate({
        target: tutorEmailVerifications.userId,
        set: { emailHash, otpHash, sentAt: now, expiresAt: new Date(now.getTime() + otpLifetimeMs), attempts: 0, verifiedAt: null },
      })
      return { kind: 'reserved' as const, sentAt: now }
    })

    if (reservation.kind === 'missing') return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })
    if (reservation.kind === 'verified') return NextResponse.json({ ok: true, verified: true })
    if (reservation.kind === 'cooldown') return NextResponse.json({ error: 'Please wait before requesting another code.', retryAfterSeconds: reservation.retryAfterSeconds }, { status: 429 })

    let providerStatus: number | undefined
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [tutor.authEmail],
          subject: 'Verify your VidyaMitra tutor email',
          text: `Your tutor verification code is ${otp}. It expires in 5 minutes. If you did not request this code, you can ignore this email.`,
          html: `<p>Your tutor verification code is <strong>${otp}</strong>.</p><p>It expires in 5 minutes. If you did not request this code, you can ignore this email.</p>`,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        providerStatus = response.status
        throw new Error('Resend rejected the tutor verification email.')
      }
    } catch (error) {
      await db.update(tutorEmailVerifications).set({ otpHash: null })
        .where(and(eq(tutorEmailVerifications.userId, tutor.id), eq(tutorEmailVerifications.sentAt, reservation.sentAt)))
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resendCooldownMs - (Date.now() - reservation.sentAt.getTime())) / 1000),
      )
      console.error('[tutor-email] OTP delivery failed', {
        error: error instanceof Error ? error.name : 'UnknownError',
        providerStatus,
      })
      return NextResponse.json({
        error: 'We could not send the verification code. Please try again later.',
        retryAfterSeconds,
      }, { status: 503 })
    }

    return NextResponse.json({ ok: true, expiresInSeconds: otpLifetimeMs / 1000, resendAfterSeconds: resendCooldownMs / 1000 })
  } catch (error) {
    console.error('[tutor-email] OTP request failed', { error: error instanceof Error ? error.name : 'UnknownError' })
    return NextResponse.json({ error: 'Email verification is temporarily unavailable.' }, { status: 503 })
  }
}
