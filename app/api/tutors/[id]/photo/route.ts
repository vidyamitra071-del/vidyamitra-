import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { profiles, tutorProfiles } from '@/lib/db/schema'
import { publicTutorVisibilityConditions } from '@/lib/tutor-visibility'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    if (!z.uuid().safeParse(id).success) {
      return NextResponse.json({ error: 'Tutor not found.' }, { status: 404 })
    }

    const user = await getRequestUser(request)
    const isOwner = user?.role === 'tutor' && user.id === id
    const isAdmin = user?.role === 'admin' && isDesignatedAdminEmail(user.authEmail)
    const [publicProfile] = await db.select({
      path: tutorProfiles.profilePhotoPath,
      contentType: tutorProfiles.profilePhotoContentType,
    }).from(tutorProfiles)
      .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
      .where(and(eq(tutorProfiles.userId, id), ...publicTutorVisibilityConditions()))
      .limit(1)

    let photo = publicProfile
    if (!photo && (isOwner || isAdmin)) {
      const [privateProfile] = await db.select({
        path: tutorProfiles.profilePhotoPath,
        contentType: tutorProfiles.profilePhotoContentType,
      }).from(tutorProfiles)
        .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
        .where(and(eq(tutorProfiles.userId, id), eq(profiles.role, 'tutor')))
        .limit(1)
      photo = privateProfile
    }

    if (!photo?.path || !photo.contentType) {
      return NextResponse.json({ error: 'Tutor photo not found.' }, { status: 404 })
    }

    const { data, error } = await createSupabaseAdminClient()
      .storage
      .from('tutor-photos')
      .createSignedUrl(photo.path, 60)

    if (error || !data?.signedUrl) {
      console.error('[tutor-photo] Signed download URL creation failed', { error: error?.name })
      return NextResponse.json({ error: 'We could not retrieve that photo.' }, { status: 500 })
    }

    const fileResponse = await fetch(data.signedUrl, { cache: 'no-store' })
    if (!fileResponse.ok || !fileResponse.body) {
      console.error('[tutor-photo] Signed file fetch failed', { status: fileResponse.status })
      return NextResponse.json({ error: 'We could not retrieve that photo.' }, { status: 502 })
    }

    return new Response(fileResponse.body, {
      headers: {
        'Content-Type': photo.contentType,
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
        'Pragma': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('[tutor-photo] Download failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'Unable to retrieve this photo.' }, { status: 500 })
  }
}
