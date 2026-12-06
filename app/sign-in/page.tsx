import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth/auth-form'
import { getActiveUser } from '@/lib/auth-server'

export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ confirmation?: string; setup?: string }>
}) {
  if (await getActiveUser()) redirect('/dashboard')
  const params = await searchParams
  const initialMessage = params.setup === 'failed'
    ? 'Your email was confirmed, but account setup could not finish. Please contact support.'
    : params.confirmation === 'failed'
      ? 'We could not confirm that email link. Request a new confirmation email and try again.'
      : undefined
  return <AuthForm mode="sign-in" initialMessage={initialMessage} />
}
