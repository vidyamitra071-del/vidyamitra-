
import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import {
  tutorCertificates,
  tutorProfiles,
  tutorSkills,
} from '@/lib/db/schema'

const skillSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum([
    'academic',
    'programming',
    'languages',
    'communication',
    'music',
    'sports',
    'arts',
    'other',
  ]),
})

const profileSchema = z.object({
  headline: z.string().trim().min(8).max(120),
  bio: z.string().trim().min(40).max(2000),
  city: z.string().trim().min(2).max(80),
  yearsExperience: z.number().int().min(0).max(60),
  hourlyFee: z.number().min(0).max(100000),
  demoFee: z.number().min(0).max(25000),
  shareContact: z.boolean().default(false),
  profilePublished: z.boolean().default(false),
  skills: z.array(skillSchema).min(1).max(20),
})

export async function PUT(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Sign in with a tutor account to continue.' },
      { status: 401 },
    )
  }

  const parsed = profileSchema.safeParse(
    await request.json().catch(() => null),
  )

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Check your profile details and try again.' },
      { status: 400 },
    )
  }

  const { skills, ...profile } = parsed.data

  const persistedProfile = {
    ...profile,
    hourlyFee: String(profile.hourlyFee),
    demoFee: String(profile.demoFee),
  }

  if (
    profile.profilePublished &&
    skills.some((skill) => skill.category === 'academic')
  ) {
    const [approved] = await db
      .select({ id: tutorCertificates.id })
      .from(tutorCertificates)
      .where(
        and(
          eq(tutorCertificates.tutorId, currentUser.id),
          eq(tutorCertificates.status, 'approved'),
        ),
      )
      .limit(1)

    if (!approved) {
      return NextResponse.json(
        {
          error:
            'Academic credentials must be approved before you publish this profile.',
        },
        { status: 409 },
      )
    }
  }

  await db.transaction(async (tx) => {
    // Establish the verified API actor for database triggers.
    // This setting is local to this transaction.
    await tx.execute(
      sql`SELECT set_config('vidyamitra.actor_id', ${currentUser.id}, true)`,
    )

    await tx
      .insert(tutorProfiles)
      .values({
        userId: currentUser.id,
        ...persistedProfile,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: tutorProfiles.userId,
        set: {
          ...persistedProfile,
          updatedAt: new Date(),
        },
      })

    await tx
      .delete(tutorSkills)
      .where(eq(tutorSkills.tutorId, currentUser.id))

    await tx.insert(tutorSkills).values(
      skills.map((skill) => ({
        id: crypto.randomUUID(),
        tutorId: currentUser.id,
        ...skill,
      })),
    )
  })

  return NextResponse.json({ ok: true })
}
