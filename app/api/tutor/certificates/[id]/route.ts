
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorCertificates } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getRequestUser(request)

    if (!currentUser) {
      return NextResponse.json(
        { error: 'Sign in to access this file.' },
        { status: 401 }
      )
    }

    if (
      currentUser.role === 'admin' &&
      !isDesignatedAdminEmail(currentUser.email)
    ) {
      return NextResponse.json(
        { error: 'Admin access denied.' },
        { status: 403 }
      )
    }

    const { id } = await context.params
    const tutorId = new URL(request.url).searchParams.get('tutorId')
    const parsedTutorId = z.uuid().safeParse(tutorId)

    if (!id || id.length > 128 || !parsedTutorId.success) {
      return NextResponse.json(
        { error: 'Invalid certificate or tutor ID.' },
        { status: 400 }
      )
    }
    const validatedTutorId = parsedTutorId.data

    const [certificate] = await db
      .select({
        tutorId: tutorCertificates.tutorId,
        pathname: tutorCertificates.pathname,
        fileName: tutorCertificates.fileName,
        contentType: tutorCertificates.contentType,
      })
      .from(tutorCertificates)
      .where(
        and(
          eq(tutorCertificates.id, id),
          eq(tutorCertificates.tutorId, validatedTutorId),
        )
      )
      .limit(1)

    if (!certificate) {
      return NextResponse.json(
        { error: 'File not found.' },
        { status: 404 }
      )
    }

    const isOwner =
      currentUser.role === 'tutor' &&
      certificate.tutorId === currentUser.id &&
      certificate.tutorId === validatedTutorId
    const isAuthorizedAdmin =
      currentUser.role === 'admin' &&
      isDesignatedAdminEmail(currentUser.email)

    if (!isOwner && !isAuthorizedAdmin) {
      return NextResponse.json(
        { error: 'You do not have access to this file.' },
        { status: 403 }
      )
    }

    if (
      !certificate.fileName ||
      certificate.fileName.includes('/') ||
      certificate.fileName.includes('\\')
    ) {
      return NextResponse.json(
        { error: 'Invalid file metadata.' },
        { status: 500 }
      )
    }

    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(certificate.contentType)) {
      return NextResponse.json(
        { error: 'Unsupported certificate file type.' },
        { status: 415 }
      )
    }

    const { data, error } = await createSupabaseAdminClient()
      .storage
      .from('certificates')
      .createSignedUrl(certificate.pathname, 60)

    if (error || !data?.signedUrl) {
      console.error(
        '[certificates] Signed download URL creation failed',
        { error: error?.name }
      )

      return NextResponse.json(
        { error: 'We could not retrieve that file.' },
        { status: 500 }
      )
    }

    const fileResponse = await fetch(data.signedUrl, { cache: 'no-store' })
    if (!fileResponse.ok || !fileResponse.body) {
      console.error('[certificates] Signed file fetch failed', {
        status: fileResponse.status,
      })
      return NextResponse.json(
        { error: 'We could not retrieve that file.' },
        { status: 502 }
      )
    }

    const safeFileName =
      certificate.fileName.replace(/[^a-zA-Z0-9._-]/g, '_') ||
      'certificate'
    return new Response(fileResponse.body, {
      headers: {
        'Content-Type': certificate.contentType,
        'Content-Disposition': `inline; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(certificate.fileName)}`,
        'Cache-Control': 'no-store, private',
        'Pragma': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('[certificates] Download failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })

    return NextResponse.json(
      { error: 'Unable to retrieve this certificate.' },
      { status: 500 }
    )
  }
}
