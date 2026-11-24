import { redirect } from 'next/navigation'
import { requireActiveUser } from '@/lib/auth-server'

export default async function DashboardRedirect() {
  const currentUser = await requireActiveUser()
  if (currentUser.role === 'admin') redirect('/admin')
  if (currentUser.role === 'tutor') redirect('/tutor')
  redirect('/learner')
}
