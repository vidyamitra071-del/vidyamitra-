
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorCertificates } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'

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

    if (!id || id.length > 128) {
      return NextResponse.json(
        { error: 'Invalid certificate ID.' },
        { status: 400 }
      )
    }

    const [certificate] = await db
      .select({
        tutorId: tutorCertificates.tutorId,
        pathname: tutorCertificates.pathname,
        fileName: tutorCertificates.fileName,
      })
      .from(tutorCertificates)
      .where(eq(tutorCertificates.id, id))
      .limit(1)

    if (!certificate) {
      return NextResponse.json(
        { error: 'File not found.' },
        { status: 404 }
      )
    }

    const isOwner = certificate.tutorId === currentUser.id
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

    const { data, error } = await createSupabaseAdminClient()
      .storage
      .from('certificates')
      .createSignedUrl(
        certificate.pathname,
        60,
        { download: certificate.fileName }
      )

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

    return NextResponse.redirect(data.signedUrl, {
      headers: {
        'Cache-Control': 'no-store, private',
        'Pragma': 'no-cache',
      },
    })
  } catch (error) {
    console.error('[certificates] Download failed:', error)

    return NextResponse.json(
      { error: 'Unable to retrieve this certificate.' },
      { status: 500 }
    )
  }
}
