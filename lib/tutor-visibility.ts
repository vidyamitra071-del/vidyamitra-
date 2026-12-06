import { and, eq, exists, isNotNull, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { profiles, tutorProfiles, tutorSkills } from '@/lib/db/schema'

export function publicTutorVisibilityConditions() {
  return [
    eq(tutorProfiles.verificationStatus, 'approved'),
    eq(tutorProfiles.profilePublished, true),
    eq(profiles.role, 'tutor'),
    eq(profiles.accountStatus, 'active'),
    sql<boolean>`char_length(btrim(${tutorProfiles.headline})) >= 8`,
    sql<boolean>`char_length(btrim(${tutorProfiles.bio})) >= 40`,
    sql<boolean>`char_length(btrim(${tutorProfiles.city})) >= 2`,
    isNotNull(tutorProfiles.hourlyFee),
    isNotNull(tutorProfiles.demoFee),
    exists(
      db
        .select({ id: tutorSkills.id })
        .from(tutorSkills)
        .where(
          and(
            eq(tutorSkills.tutorId, tutorProfiles.userId),
            sql<boolean>`char_length(btrim(${tutorSkills.name})) >= 2`,
          ),
        ),
    ),
  ]
}
