import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Administrator sign in' }

export default function AdminSignInPage() {
  redirect('/admin-login')
}
