import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth/auth-form'
import { getActiveUser } from '@/lib/auth-server'

export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage() {
  if (await getActiveUser()) redirect('/dashboard')
  return <AuthForm mode="sign-in" />
}
