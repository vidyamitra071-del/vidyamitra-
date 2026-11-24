import Link from 'next/link'
import { BookOpen } from 'lucide-react'

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 bg-card">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-10 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div>
          <Link href="/" className="brand-lockup">
            <span className="brand-mark"><BookOpen aria-hidden="true" /></span>
            <span>vidya<span className="brand-name-accent">mitra</span></span>
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
            A little more confidence in every next step. Learn with people who meet you where you are.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
          <Link href="/tutors" className="footer-link">Find a tutor</Link>
          <Link href="/contact" className="footer-link">Contact</Link>
          <Link href="/terms" className="footer-link">Terms &amp; privacy</Link>
        </div>
        <p className="text-xs text-muted-foreground md:text-right">© {new Date().getFullYear()} VidyaMitra</p>
      </div>
    </footer>
  )
}
