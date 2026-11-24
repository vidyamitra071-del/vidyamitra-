import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth/auth-form'
import { getActiveUser } from '@/lib/auth-server'

export const metadata: Metadata = { title: 'Administrator sign in' }

export default async function AdminLoginPage() {
  const currentUser = await getActiveUser()
  if (currentUser?.role === 'admin') redirect('/admin')
  if (currentUser) redirect('/dashboard')

  return <AuthForm mode="sign-in" adminOnly />
}
