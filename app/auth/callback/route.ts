import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { initializeOnboardingProfile } from '@/lib/onboarding'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  if (!code) return NextResponse.redirect(new URL('/sign-in', url.origin))

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    console.error('[auth] Email confirmation exchange failed', { error: error.name })
    return NextResponse.redirect(new URL('/sign-in?confirmation=failed', url.origin))
  }

  const metadataRole = data.user?.user_metadata?.role
  if (data.user && (metadataRole === 'learner' || metadataRole === 'tutor')) {
    try {
      await initializeOnboardingProfile(data.user.id, metadataRole)
    } catch (onboardingError) {
      console.error('[auth] Email-confirmation onboarding failed', {
        reason: onboardingError instanceof Error ? onboardingError.name : 'UnknownError',
      })
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) {
        console.error('[auth] Sign-out after onboarding failure failed', { error: signOutError.name })
      }
      return NextResponse.redirect(new URL('/sign-in?setup=failed', url.origin))
    }
  }

  return NextResponse.redirect(new URL('/dashboard', url.origin))
}
