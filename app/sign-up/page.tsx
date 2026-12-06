import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthForm, type RegistrationRole } from '@/components/auth/auth-form'
import { TutorAccountHandoff } from '@/components/auth/tutor-account-handoff'
import { getActiveUser } from '@/lib/auth-server'

export const metadata: Metadata = { title: 'Create an account' }

type SignUpPageProps = { searchParams: Promise<{ role?: string }> }

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const { role } = await searchParams
  const currentUser = await getActiveUser()
  if (currentUser) {
    if (role === 'tutor' && currentUser.role === 'learner') {
      return <TutorAccountHandoff />
    }
    redirect('/dashboard')
  }

  const initialRole: RegistrationRole = role === 'tutor' ? 'tutor' : 'learner'
  return <AuthForm mode="sign-up" initialRole={initialRole} />
}
