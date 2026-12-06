import { and, eq, gt, lt, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { hashTutorEmail, verifyTutorEmailOtp } from '@/lib/auth/tutor-email-otp'
import { db } from '@/lib/db'
import { tutorEmailVerifications, tutorProfiles } from '@/lib/db/schema'

const verifySchema = z.object({ otp: z.string().trim().regex(/^\d{6}$/) }).strict()

export async function POST(request: Request) {
  const tutor = await requestHasRole(request, 'tutor')
  if (!tutor) return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })
  const parsed = verifySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Enter the six-digit code sent to your registered email.' }, { status: 400 })

  try {
    const currentEmailHash = hashTutorEmail(tutor.authEmail)
    const result = await db.transaction(async (tx) => {
      const [profile] = await tx.select({ userId: tutorProfiles.userId })
        .from(tutorProfiles).where(eq(tutorProfiles.userId, tutor.id)).for('update').limit(1)
      if (!profile) return { kind: 'missing' as const }
      const [challenge] = await tx.select().from(tutorEmailVerifications)
        .where(eq(tutorEmailVerifications.userId, tutor.id)).for('update').limit(1)
      if (!challenge || challenge.emailHash !== currentEmailHash) return { kind: 'challenge' as const }
      if (challenge.verifiedAt) return { kind: 'verified' as const }

      const now = new Date()
      if (challenge.expiresAt.getTime() <= now.getTime()) {
        await tx.update(tutorEmailVerifications).set({ otpHash: null })
          .where(eq(tutorEmailVerifications.userId, tutor.id))
        return { kind: 'expired' as const }
      }
      if (challenge.attempts >= 5) {
        await tx.update(tutorEmailVerifications).set({ otpHash: null })
          .where(eq(tutorEmailVerifications.userId, tutor.id))
        return { kind: 'limited' as const }
      }

      const [attempt] = await tx.update(tutorEmailVerifications).set({
        attempts: sql`${tutorEmailVerifications.attempts} + 1`,
      }).where(and(
        eq(tutorEmailVerifications.userId, tutor.id),
        eq(tutorEmailVerifications.sentAt, challenge.sentAt),
        gt(tutorEmailVerifications.expiresAt, now),
        lt(tutorEmailVerifications.attempts, 5),
      )).returning({ userId: tutorEmailVerifications.userId, attempts: tutorEmailVerifications.attempts })
      if (!attempt) return { kind: 'limited' as const }
      if (!challenge.otpHash || !verifyTutorEmailOtp(tutor.id, challenge.emailHash, parsed.data.otp, challenge.otpHash)) {
        if (attempt.attempts >= 5) {
          await tx.update(tutorEmailVerifications).set({ otpHash: null })
            .where(eq(tutorEmailVerifications.userId, tutor.id))
          return { kind: 'limited' as const }
        }
        return { kind: 'incorrect' as const }
      }

      await tx.update(tutorEmailVerifications).set({ verifiedAt: now, otpHash: null })
        .where(eq(tutorEmailVerifications.userId, tutor.id))
      return { kind: 'verified' as const }
    })

    if (result.kind === 'missing') return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })
    if (result.kind === 'challenge') return NextResponse.json({ error: 'Request a new verification code first.' }, { status: 409 })
    if (result.kind === 'expired') return NextResponse.json({ error: 'This code has expired. Request a new one.' }, { status: 410 })
    if (result.kind === 'limited') return NextResponse.json({ error: 'Too many attempts. Request a new code.' }, { status: 429 })
    if (result.kind === 'incorrect') return NextResponse.json({ error: 'The code is incorrect.' }, { status: 400 })
    return NextResponse.json({ ok: true, verified: true })
  } catch (error) {
    console.error('[tutor-email] OTP verification failed', { error: error instanceof Error ? error.name : 'UnknownError' })
    return NextResponse.json({ error: 'Email verification is temporarily unavailable.' }, { status: 503 })
  }
}
