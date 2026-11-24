import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) {
    return NextResponse.json(
      { error: 'Active administrator access is required.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
