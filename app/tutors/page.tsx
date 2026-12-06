import type { Metadata } from 'next'
import Link from 'next/link'
import { and, eq, exists, gte, ilike, inArray, lte } from 'drizzle-orm'
import { SearchX } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { TutorSearchForm } from '@/components/directory/tutor-search-form'
import { TutorCard } from '@/components/tutors/tutor-card'
import { getActiveUser } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { profiles, tutorAvailability, tutorCertificates, tutorFavorites, tutorProfiles, tutorSkills, type SkillCategory } from '@/lib/db/schema'
import { publicTutorVisibilityConditions } from '@/lib/tutor-visibility'

export const metadata: Metadata = { title: 'Find a tutor' }

type SearchParams = Promise<{ q?: string; city?: string; category?: string; maxFee?: string; weekday?: string }>
const categoryValues = new Set(['academic', 'programming', 'languages', 'communication', 'music', 'sports', 'arts', 'other'])

function formatCategory(category: string): SkillCategory | '' {
  return categoryValues.has(category) ? (category as SkillCategory) : ''
}

export default async function TutorsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const q = (params.q ?? '').trim().slice(0, 80)
  const city = (params.city ?? '').trim().slice(0, 80)
  const category = formatCategory((params.category ?? '').trim())
  const maxFeeInput = (params.maxFee ?? '').trim()
  const maxFee = maxFeeInput ? Number(maxFeeInput) : Number.NaN
  const weekday = params.weekday === '' || params.weekday === undefined ? null : Number(params.weekday)
  const conditions = [...publicTutorVisibilityConditions()]
  const topicConditions: (typeof conditions[number])[] = []
  const preferenceConditions: (typeof conditions[number])[] = []

  if (city) preferenceConditions.push(ilike(tutorProfiles.city, `%${city.replace(/[%_]/g, '\\$&')}%`))
  if (Number.isFinite(maxFee) && maxFee >= 0) preferenceConditions.push(lte(tutorProfiles.hourlyFee, String(maxFee)))
  if (category) {
    topicConditions.push(exists(db.select({ id: tutorSkills.id }).from(tutorSkills).where(and(eq(tutorSkills.tutorId, tutorProfiles.userId), eq(tutorSkills.category, category)))) as typeof conditions[number])
  }
  if (q) {
    conditions.push(exists(db.select({ id: tutorSkills.id }).from(tutorSkills).where(and(eq(tutorSkills.tutorId, tutorProfiles.userId), ilike(tutorSkills.name, `%${q.replace(/[%_]/g, '\\$&')}%`)))) as typeof conditions[number])
  }
  if (weekday !== null && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) {
    preferenceConditions.push(exists(db.select({ id: tutorAvailability.id }).from(tutorAvailability).where(and(eq(tutorAvailability.tutorId, tutorProfiles.userId), eq(tutorAvailability.weekday, weekday)))) as typeof conditions[number])
  }

  const [exactTutors, currentUser] = await Promise.all([
    db
      .select({ id: tutorProfiles.userId, name: profiles.name, headline: tutorProfiles.headline, city: tutorProfiles.city, hourlyFee: tutorProfiles.hourlyFee, demoFee: tutorProfiles.demoFee, profilePhotoPath: tutorProfiles.profilePhotoPath })
      .from(tutorProfiles)
      .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
      .where(and(...conditions, ...topicConditions, ...preferenceConditions))
      .orderBy(tutorProfiles.createdAt)
      .limit(48),
    getActiveUser(),
  ])
  const relatedTutors =
    exactTutors.length === 0 && (q || category)
      ? await db
          .select({ id: tutorProfiles.userId, name: profiles.name, headline: tutorProfiles.headline, city: tutorProfiles.city, hourlyFee: tutorProfiles.hourlyFee, demoFee: tutorProfiles.demoFee, profilePhotoPath: tutorProfiles.profilePhotoPath })
          .from(tutorProfiles)
          .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
          .where(and(...conditions, ...topicConditions))
          .orderBy(tutorProfiles.createdAt)
          .limit(12)
      : []
  const tutors = exactTutors.length > 0 ? exactTutors : relatedTutors
  const showingRelatedTutors = exactTutors.length === 0 && relatedTutors.length > 0
  const ids = tutors.map((tutor) => tutor.id)
  const [skillRows, verifiedRows, favoriteRows] = await Promise.all([
    ids.length ? db.select({ tutorId: tutorSkills.tutorId, name: tutorSkills.name, category: tutorSkills.category }).from(tutorSkills).where(inArray(tutorSkills.tutorId, ids)) : Promise.resolve([]),
    ids.length ? db.select({ tutorId: tutorCertificates.tutorId }).from(tutorCertificates).where(and(inArray(tutorCertificates.tutorId, ids), eq(tutorCertificates.status, 'approved'))) : Promise.resolve([]),
    currentUser?.role === 'learner' && ids.length ? db.select({ tutorId: tutorFavorites.tutorId }).from(tutorFavorites).where(and(eq(tutorFavorites.learnerId, currentUser.id), inArray(tutorFavorites.tutorId, ids))) : Promise.resolve([]),
  ])
  const skillsByTutor = new Map<string, string[]>()
  const academicTutorIds = new Set<string>()
  for (const skill of skillRows) {
    skillsByTutor.set(skill.tutorId, [...(skillsByTutor.get(skill.tutorId) ?? []), skill.name])
    if (skill.category === 'academic') academicTutorIds.add(skill.tutorId)
  }
  const verifiedIds = new Set(verifiedRows.map((row) => row.tutorId))
  const favoriteIds = new Set(favoriteRows.map((row) => row.tutorId))

  return (
    <>
      <SiteHeader />
      <main className="directory-page">
        <section className="directory-hero">
          <div className="directory-hero-inner">
            <p className="section-kicker">Meet your next learning partner</p>
            <h1 className="section-title">Find a tutor who fits <em>you.</em></h1>
            <p className="section-description">Browse profiles, compare rates and propose a demo fee. Your tutor confirms the time and amount before the session is booked.</p>
          </div>
        </section>
        <section className="directory-layout">
          <aside className="directory-filter-panel">
            <div className="filter-title-row"><div><p className="section-kicker">Make it yours</p><h2>Find your fit</h2></div><SearchX aria-hidden="true" /></div>
            <TutorSearchForm
              key={JSON.stringify([q, city, category, params.maxFee ?? '', params.weekday ?? ''])}
              q={q}
              city={city}
              category={category}
              maxFee={params.maxFee}
              weekday={params.weekday}
            />
          </aside>
          <div className="directory-results">
            <div className="results-heading">
              <div>
                <h2>{showingRelatedTutors ? 'Related tutors' : `${tutors.length} ${tutors.length === 1 ? 'tutor' : 'tutors'} to explore`}</h2>
                <p>{showingRelatedTutors ? 'No exact matches were available. These tutors match your subject or category, with location, rate, and availability filters relaxed.' : 'Profiles with reviewed credentials are marked clearly.'}</p>
              </div>
              {(q || city || category || params.maxFee || params.weekday) && <Link href="/tutors" className="clear-filters">Clear filters</Link>}
            </div>
            {tutors.length ? (
              <div className="tutor-results-grid">
                {tutors.map((tutor) => (
                  <TutorCard key={tutor.id} tutor={{
                    id: tutor.id,
                    name: tutor.name,
                    headline: tutor.headline,
                    city: tutor.city,
                    hourlyFee: tutor.hourlyFee,
                    demoFee: tutor.demoFee,
                    profilePhoto: tutor.profilePhotoPath ? `/api/tutors/${encodeURIComponent(tutor.id)}/photo` : null,
                    skills: skillsByTutor.get(tutor.id) ?? [],
                    verified: verifiedIds.has(tutor.id),
                    demoFirst: academicTutorIds.has(tutor.id) && !verifiedIds.has(tutor.id),
                    favorited: favoriteIds.has(tutor.id),
                  }} />
                ))}
              </div>
            ) : (
              <div className="directory-empty">
                <span className="empty-icon"><SearchX aria-hidden="true" /></span>
                <h2>No tutor matches those filters yet.</h2>
                <p>Try another subject or city, or come back as more tutors join the community.</p>
                <Link href="/tutors" className="text-link">Clear your filters <span aria-hidden="true">→</span></Link>
              </div>
            )}
          </div>
        </section>
        <section className="directory-join"><p>Ready to share what you know?</p><Link href="/sign-up?role=tutor">Build your tutor profile <span aria-hidden="true">→</span></Link></section>
      </main>
      <SiteFooter />
    </>
  )
}
