import Link from 'next/link'
import {
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  CalendarCheck2,
  Code2,
  HeartHandshake,
  Languages,
  Music2,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { buttonVariants } from '@/components/ui/button'
import { HeroSearch } from '@/components/landing/hero-search'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'

const subjectGroups = [
  { label: 'School & college', category: 'academic', detail: 'Maths, science, humanities', icon: BookOpenCheck, tone: 'lavender' },
  { label: 'Tech & coding', category: 'programming', detail: 'Build practical skills', icon: Code2, tone: 'sage' },
  { label: 'Languages', category: 'languages', detail: 'Speak with confidence', icon: Languages, tone: 'peach' },
  { label: 'Music & the arts', category: 'music', detail: 'Make room to create', icon: Music2, tone: 'butter' },
]

const learnerSteps = [
  { number: '01', title: 'Tell us what you want to learn', text: 'Search by subject, budget and city. Compare profiles at your own pace.' },
  { number: '02', title: 'Meet your shortlist', text: 'Propose a demo fee and time, then let the tutor confirm them with you.' },
  { number: '03', title: 'Keep learning together', text: 'Your schedule, messages and next steps live in one simple dashboard.' },
]

const tutorBenefits = [
  'Choose the subjects and rates that work for you',
  'Share qualifications privately for review',
  'Manage demo requests, availability and messages',
]

function HeroSection() {
  return (
    <section className="hero-section">
      <div className="hero-grid">
        <div className="hero-copy">
          <Badge variant="outline" className="eyebrow-badge">
            <Sparkles aria-hidden="true" data-icon="inline-start" />
            Learning, with a little more heart
          </Badge>
          <h1 className="hero-title">
            The right person can make <em>all the difference.</em>
          </h1>
          <p className="hero-description">
            Find a tutor who understands your goals, your pace and the way you learn best.
          </p>
          <HeroSearch />
          <div className="hero-assurance">
            <span><ShieldCheck aria-hidden="true" /> Academic credentials reviewed</span>
            <span><HeartHandshake aria-hidden="true" /> You choose what feels right</span>
          </div>
        </div>

        <div className="hero-visual" aria-label="How VidyaMitra brings learners and tutors together">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-note note-top">
            <span className="note-icon note-icon-saffron"><UsersRound aria-hidden="true" /></span>
            <span><strong>Made for your goals</strong><small>Learning that starts with you</small></span>
          </div>
          <Card className="match-card">
            <CardContent className="p-0">
              <div className="match-card-topline">
                <span className="match-kicker">A thoughtful first step</span>
                <Badge variant="secondary" className="soft-badge">Your pace, your way</Badge>
              </div>
              <div className="match-illustration" aria-hidden="true">
                <div className="illustration-sun" />
                <div className="illustration-book book-back" />
                <div className="illustration-book book-front"><span /><span /><span /></div>
                <div className="illustration-spark spark-one">✳</div>
                <div className="illustration-spark spark-two">✦</div>
              </div>
              <div className="match-card-footer">
                <div>
                  <p className="match-title">Start with a conversation.</p>
                  <p className="match-copy">Meet your tutor in a demo session, with the fee agreed directly.</p>
                </div>
                <span className="match-arrow"><ArrowRight aria-hidden="true" /></span>
              </div>
            </CardContent>
          </Card>
          <div className="hero-note note-bottom">
            <span className="note-icon note-icon-green"><BadgeCheck aria-hidden="true" /></span>
            <span><strong>Trust, thoughtfully built in</strong><small>Private credentials. Clear next steps.</small></span>
          </div>
        </div>
      </div>
      <div className="hero-bottom-line">
        <span>Good things start with a question.</span>
        <span className="hero-bottom-mark">Scroll to find your next step <span aria-hidden="true">↓</span></span>
      </div>
    </section>
  )
}

function SubjectsSection() {
  return (
    <section className="section-wrap subjects-section" id="subjects">
      <div className="section-heading-row">
        <div>
          <p className="section-kicker">Curiosity has no category</p>
          <h2 className="section-title">A place for whatever you&apos;re ready to learn.</h2>
        </div>
        <Link href="/tutors" className="text-link">Explore all tutors <ArrowRight aria-hidden="true" /></Link>
      </div>
      <div className="subject-grid">
        {subjectGroups.map(({ label, category, detail, icon: Icon, tone }) => (
          <Link href={`/tutors?category=${encodeURIComponent(category)}`} key={label} className="subject-link">
            <Card className="subject-card">
              <CardContent className="flex items-start justify-between gap-4 p-6">
                <div>
                  <span className={`subject-icon subject-${tone}`}><Icon aria-hidden="true" /></span>
                  <h3 className="mt-7 text-lg font-semibold">{label}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
                </div>
                <ArrowRight aria-hidden="true" className="subject-arrow size-5" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  )
}

function HowItWorksSection() {
  return (
    <section className="how-section" id="how-it-works">
      <div className="section-wrap">
        <div className="how-intro">
          <p className="section-kicker">A calmer way to begin</p>
          <h2 className="section-title">From “I want to learn” to “I can do this.”</h2>
          <p className="section-description">No pressure to get it all right at once. Just a clear next step, and a person in your corner.</p>
        </div>
        <div className="steps-grid">
          {learnerSteps.map((step) => (
            <article key={step.number} className="step-card">
              <span className="step-number">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
        <div className="trust-strip">
          <span><ShieldCheck aria-hidden="true" /> Credentials stay private</span>
          <span><CalendarCheck2 aria-hidden="true" /> Demo sessions set expectations</span>
          <span><HeartHandshake aria-hidden="true" /> Learners choose to continue</span>
        </div>
      </div>
    </section>
  )
}

function TutorInviteSection() {
  return (
    <section className="section-wrap tutor-invite-section" id="for-tutors">
      <div className="tutor-invite-card">
        <div className="tutor-invite-content">
          <p className="section-kicker">For the people who teach</p>
          <h2 className="section-title">Your knowledge can change someone&apos;s next chapter.</h2>
          <p className="section-description">Build a profile that reflects how you teach. Set your rates, share your availability and meet learners who are ready to grow.</p>
          <ul className="benefit-list">
            {tutorBenefits.map((benefit) => <li key={benefit}><span aria-hidden="true">✓</span>{benefit}</li>)}
          </ul>
          <Link href="/sign-up?role=tutor" className={buttonVariants({ size: 'lg', className: 'rounded-full px-6' })}>
            Join as a tutor <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Link>
        </div>
        <div className="tutor-invite-art" aria-hidden="true">
          <div className="invite-sun" />
          <div className="invite-card invite-card-main">
            <div className="invite-avatar">V</div>
            <div className="invite-lines"><span /><span /><span /></div>
            <div className="invite-badge"><BadgeCheck /> Verified profile</div>
          </div>
          <div className="invite-card invite-card-small"><CalendarCheck2 /><span>Room to teach<br />on your terms</span></div>
          <div className="invite-stem" />
        </div>
      </div>
    </section>
  )
}

function FinalCallToAction() {
  return (
    <section className="final-cta">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-5 py-14 sm:px-8 md:flex-row md:items-center md:py-20">
        <div>
          <p className="section-kicker">Your next step starts here</p>
          <h2 className="section-title max-w-2xl">There&apos;s more than one way to be good at learning.</h2>
        </div>
        <Link href="/sign-up?role=learner" className={buttonVariants({ size: 'lg', className: 'rounded-full bg-primary px-6 text-primary-foreground hover:bg-primary/90' })}>
          Find your person <ArrowRight data-icon="inline-end" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}

export function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroSection />
        <SubjectsSection />
        <HowItWorksSection />
        <TutorInviteSection />
        <FinalCallToAction />
      </main>
      <SiteFooter />
    </>
  )
}
