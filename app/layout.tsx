import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: {
    default: 'VidyaMitra — Find your person in learning',
    template: '%s | VidyaMitra',
  },
  description:
    'Find a tutor who understands your goals, your pace and the way you learn best. Discover reviewed profiles and demo sessions with fees agreed directly between tutor and learner.',
  applicationName: 'VidyaMitra',
  keywords: ['tutor marketplace', 'online tutors India', 'private tutor', 'learn new skills'],
  openGraph: {
    title: 'VidyaMitra — Find your person in learning',
    description: 'A thoughtful way to find a tutor who meets you where you are.',
    type: 'website',
    locale: 'en_IN',
  },
  icons: {
    icon: '/icon.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f6f3eb',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" data-scroll-behavior="smooth">
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
