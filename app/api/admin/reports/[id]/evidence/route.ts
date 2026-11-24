import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { userReports } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  const { id } = await context.params
  const [report] = await db.select({ evidencePath: userReports.evidencePath }).from(userReports).where(eq(userReports.id, id)).limit(1)
  if (!report?.evidencePath) return NextResponse.json({ error: 'Evidence not found.' }, { status: 404 })
  const { data, error } = await createSupabaseAdminClient()
    .storage.from('report-evidence')
    .createSignedUrl(report.evidencePath, 60, { download: true })
  if (error) {
    console.error('[reports] Evidence URL creation failed', { error: error.name })
    return NextResponse.json({ error: 'Could not retrieve the evidence file.' }, { status: 500 })
  }
  return NextResponse.redirect(data.signedUrl, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
