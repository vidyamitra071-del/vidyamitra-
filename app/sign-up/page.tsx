import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthForm, type RegistrationRole } from '@/components/auth/auth-form'
import { getActiveUser } from '@/lib/auth-server'

export const metadata: Metadata = { title: 'Create an account' }

type SignUpPageProps = { searchParams: Promise<{ role?: string }> }

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  if (await getActiveUser()) redirect('/dashboard')
  const { role } = await searchParams
  const initialRole: RegistrationRole = role === 'tutor' ? 'tutor' : 'learner'
  return <AuthForm mode="sign-up" initialRole={initialRole} />
}
