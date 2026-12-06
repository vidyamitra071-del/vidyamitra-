import Link from 'next/link'
import { BookOpen, CalendarDays, Compass, FileCheck2, LayoutDashboard, MessageCircle, Settings, ShieldCheck, UsersRound, UserRoundCog, ScrollText, Activity } from 'lucide-react'
import { SignOutButton } from '@/components/dashboard/sign-out-button'
import type { UserRole } from '@/lib/db/schema'

const navigation: Record<UserRole, { href: string; label: string; icon: typeof LayoutDashboard }[]> = {
  learner: [
    { href: '/learner', label: 'Overview', icon: LayoutDashboard },
    { href: '/tutors', label: 'Find a tutor', icon: Compass },
    { href: '/learner#bookings', label: 'My demos', icon: CalendarDays },
    { href: '/learner#saved', label: 'Saved tutors', icon: BookOpen },
  ],
  tutor: [
    { href: '/tutor', label: 'Overview', icon: LayoutDashboard },
    { href: '/tutor#profile-editor', label: 'My profile', icon: UsersRound },
    { href: '/tutor#availability', label: 'Availability', icon: CalendarDays },
    { href: '/tutor#certificates', label: 'Credentials', icon: FileCheck2 },
  ],
  admin: [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard },
    { href: '/admin#tutor-verification', label: 'Tutor verification', icon: FileCheck2 },
    { href: '/admin#accounts', label: 'Accounts', icon: UserRoundCog },
    { href: '/admin#activity', label: 'Bookings & sessions', icon: Activity },
    { href: '/admin#certificates', label: 'Credentials', icon: ShieldCheck },
    { href: '/admin#reports', label: 'Reports', icon: MessageCircle },
    { href: '/admin#contact-settings', label: 'Contact settings', icon: Settings },
    { href: '/admin#audit-history', label: 'Audit history', icon: ScrollText },
  ],
}

const labels: Record<UserRole, string> = { learner: 'Learner space', tutor: 'Tutor space', admin: 'Administration' }

export function PortalLayout({ children, role, name }: { children: React.ReactNode; role: UserRole; name: string }) {
  return (
    <div className="portal-shell">
      <aside className="portal-sidebar">
        <Link href="/" className="brand-lockup portal-brand"><span className="brand-mark"><BookOpen aria-hidden="true" /></span><span>vidya<span className="brand-name-accent">mitra</span></span></Link>
        <div className="portal-role-label">{labels[role]}</div>
        <nav aria-label="Workspace navigation" className="portal-nav">
          {navigation[role].map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="portal-nav-link"><Icon aria-hidden="true" />{label}</Link>)}
        </nav>
        <div className="portal-sidebar-bottom"><p>Learning grows better together.</p><Link href="/contact">Need help? Contact us</Link></div>
      </aside>
      <div className="portal-main">
        <header className="portal-topbar">
          <Link href="/" className="brand-lockup portal-mobile-brand"><span className="brand-mark"><BookOpen aria-hidden="true" /></span><span>vidya<span className="brand-name-accent">mitra</span></span></Link>
          <div className="portal-welcome"><span className="portal-welcome-caption">A good day to keep growing,</span><strong>{name}</strong></div>
          <SignOutButton />
        </header>
        <main className="portal-content">{children}</main>
      </div>
    </div>
  )
}
