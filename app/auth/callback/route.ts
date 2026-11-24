import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  if (!code) return NextResponse.redirect(new URL('/sign-in', url.origin))

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    console.error('[auth] Email confirmation exchange failed', { error: error.name })
    return NextResponse.redirect(new URL('/sign-in?confirmation=failed', url.origin))
  }

  return NextResponse.redirect(new URL('/dashboard', url.origin))
}
