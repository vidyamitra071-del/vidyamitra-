import Link from 'next/link'
import { BookOpen, Menu } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'

const navItems = [
  { label: 'Find a tutor', href: '/tutors' },
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'For tutors', href: '/#for-tutors' },
]

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
        <Link href="/" aria-label="VidyaMitra home" className="brand-lockup">
          <span className="brand-mark"><BookOpen aria-hidden="true" /></span>
          <span>vidya<span className="brand-name-accent">mitra</span></span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-8 md:flex">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className="nav-link">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link href="/sign-in" className="nav-link px-3 py-2">Log in</Link>
          <Link href="/admin-login" className="nav-link px-3 py-2">Admin</Link>
          <Link href="/sign-up" className={buttonVariants({ size: 'lg', className: 'rounded-full px-5' })}>
            Get started
          </Link>
        </div>

        <details className="mobile-menu md:hidden">
          <summary aria-label="Open navigation menu">
            <Menu aria-hidden="true" />
          </summary>
          <nav aria-label="Mobile navigation" className="mobile-menu-panel">
            {navItems.map((item) => (
              <Link key={item.href} href={item.href} className="mobile-menu-link">
                {item.label}
              </Link>
            ))}
            <Link href="/sign-in" className="mobile-menu-link">Log in</Link>
            <Link href="/admin-login" className="mobile-menu-link">Administrator sign in</Link>
            <Link href="/sign-up" className={buttonVariants({ size: 'lg', className: 'mt-2 rounded-full' })}>
              Get started
            </Link>
          </nav>
        </details>
      </div>
    </header>
  )
}
