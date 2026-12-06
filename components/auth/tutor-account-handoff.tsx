import Link from 'next/link'
import { BookOpen } from 'lucide-react'
import { SignOutButton } from '@/components/dashboard/sign-out-button'

export function TutorAccountHandoff() {
  return (
    <main className="auth-shell">
      <Link href="/" className="auth-brand" aria-label="VidyaMitra home">
        <span className="brand-mark"><BookOpen aria-hidden="true" /></span>
        <span>vidya<span className="brand-name-accent">mitra</span></span>
      </Link>
      <section className="auth-card">
        <div className="auth-card-heading">
          <p className="section-kicker">Separate tutor account</p>
          <h1>Your learner account stays yours.</h1>
          <p>To build a tutor profile, sign out and create a separate account for teaching. Your learner account and its activity will remain unchanged.</p>
        </div>
        <SignOutButton
          redirectTo="/sign-up?role=tutor"
          label="Sign out and continue to tutor sign-up"
        />
        <p className="auth-switch">
          <Link href="/dashboard">Return to your learner dashboard</Link>
        </p>
      </section>
      <p className="auth-back"><Link href="/">← Back to VidyaMitra</Link></p>
    </main>
  )
}
