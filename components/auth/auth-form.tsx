'use client'

import { useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, BookOpen, Check, LoaderCircle } from 'lucide-react'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'
import { requestWelcomeEmailBestEffort } from '@/lib/auth/welcome-email-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type AuthMode = 'sign-in' | 'sign-up'
export type RegistrationRole = 'learner' | 'tutor'

type AuthFailure = { status?: number; code?: string }

function getAuthFailureMessage(error: AuthFailure, mode: AuthMode) {
  if (error.code === 'INVALID_ORIGIN') {
    return 'This request could not be verified. Refresh the page and try again.'
  }
  if (error.status === 429) {
    return 'There have been too many attempts. Please wait a few minutes and try again.'
  }
  if (error.status !== undefined && error.status >= 500) {
    return 'Sign-in is temporarily unavailable. Please try again in a moment.'
  }
  if (error.status === 403) {
    return 'This account cannot sign in right now. Please contact support if you believe this is an error.'
  }
  return mode === 'sign-up'
    ? 'We could not create your account. Check your details, or sign in if you already have an account.'
    : 'We could not sign you in. Check your email and password and try again.'
}

export function AuthForm({
  mode,
  initialRole = 'learner',
  adminOnly = false,
  initialMessage = '',
}: {
  mode: AuthMode
  initialRole?: RegistrationRole
  adminOnly?: boolean
  initialMessage?: string
}) {
  const router = useRouter()
  const [role, setRole] = useState<RegistrationRole>(initialRole)
  const [message, setMessage] = useState(initialMessage)
  const [pending, startTransition] = useTransition()
  const isSignUp = mode === 'sign-up'

  function clearMessage() {
    if (message) setMessage('')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const name = String(formData.get('name') ?? '').trim()
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    setMessage('')

    startTransition(async () => {
      let authEstablished = false
      try {
        if (isSignUp) {
          const supabase = createSupabaseBrowserClient()
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { name, role },
            },
          })
          if (error) {
            if (adminOnly) {
              console.error('[auth] Admin sign-in rejected by Supabase Auth', {
                status: error.status,
                code: error.code,
              })
            }
            setMessage(getAuthFailureMessage(error, mode))
            return
          }
          authEstablished = true
          if (!data.session) {
            setMessage('Your account was created, but this Supabase project still requires email confirmation. Disable Confirm email in Supabase Auth to enable immediate sign-in.')
            return
          }
        } else {
          const supabase = createSupabaseBrowserClient()
          const { error } = await supabase.auth.signInWithPassword({ email, password })
          if (error) {
            if (adminOnly) {
              console.error('[auth] Admin sign-in rejected by Supabase Auth', {
                status: error.status,
                code: error.code,
              })
            }
            setMessage(getAuthFailureMessage(error, mode))
            return
          }
          authEstablished = true
        }

        const supabase = createSupabaseBrowserClient()
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) {
          if (adminOnly) {
            console.error('[auth] Admin session validation failed', {
              status: sessionError.status,
              code: sessionError.code,
            })
            setMessage('Your credentials were accepted, but we could not validate the administrator session. Please try again.')
          } else {
            setMessage(getAuthFailureMessage(sessionError, mode))
          }
          return
        }
        if (!sessionData.session?.user) {
          setMessage('Your details were accepted, but we could not start a secure session. Refresh the page and try again.')
          return
        }

        if (adminOnly) {
          const verification = await fetch('/api/admin-login/verify', {
            cache: 'no-store',
          })
          if (!verification.ok) {
            const { error: signOutError } = await supabase.auth.signOut()
            if (signOutError) {
              console.error('[auth] Sign-out after denied admin login failed', { error: signOutError.name })
            }
            setMessage(
              verification.status !== 403
                ? 'We could not verify administrator access. Please try again.'
                : 'This account does not have administrator access.',
            )
            return
          }
          router.push('/admin')
          router.refresh()
          return
        }

        let recoveredOnboarding = false
        if (!adminOnly) {
          const onboarding = await fetch('/api/onboarding', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(isSignUp ? { role } : {}),
          })
          const onboardingResult = await onboarding.json().catch(() => null) as {
            error?: unknown
            recovered?: unknown
          } | null
          if (!onboarding.ok) {
            const detail = typeof onboardingResult?.error === 'string'
              ? onboardingResult.error
              : 'Account setup is temporarily unavailable. Please try again.'
            setMessage(isSignUp
              ? `Your account was created, but setup could not finish. ${detail}`
              : `You are signed in, but account setup could not finish. Try signing in again to retry setup; do not create another account. ${detail}`)
            return
          }
          recoveredOnboarding = onboardingResult?.recovered === true
        }

        if (isSignUp || recoveredOnboarding) {
          await requestWelcomeEmailBestEffort()
        }

        router.push('/dashboard')
        router.refresh()
      } catch (error) {
        if (adminOnly && authEstablished) {
          try {
            const { error: signOutError } = await createSupabaseBrowserClient().auth.signOut()
            if (signOutError) {
              console.error('[auth] Sign-out after failed administrator verification failed', { error: signOutError.name })
            }
          } catch (signOutError) {
            console.error('[auth] Sign-out after failed administrator verification failed', {
              error: signOutError instanceof Error ? signOutError.name : 'UnknownError',
            })
          }
          console.error('[auth] Administrator verification request failed after authentication', {
            error: error instanceof Error ? error.name : 'UnknownError',
          })
          setMessage('We could not verify administrator access. Please try again.')
          return
        }
        setMessage(
          error instanceof TypeError
            ? isSignUp
              ? 'We could not reach the account service. If account creation may have completed, try signing in before creating another account.'
              : 'We could not reach the sign-in service. Check your connection and try again.'
            : isSignUp
              ? 'We could not create your account. Please try again.'
              : 'We could not sign you in. Check your details and try again.',
        )
      }
    })
  }

  return (
    <div className="auth-shell">
      <Link href="/" className="auth-brand" aria-label="VidyaMitra home">
        <span className="brand-mark"><BookOpen aria-hidden="true" /></span>
        <span>vidya<span className="brand-name-accent">mitra</span></span>
      </Link>
      <div className="auth-card">
        <div className="auth-card-heading">
          <p className="section-kicker">{adminOnly ? 'Restricted access' : isSignUp ? 'A good place to begin' : 'Welcome back'}</p>
          <h1>{adminOnly ? 'Administrator sign in.' : isSignUp ? 'Make room to grow.' : 'Good to see you again.'}</h1>
          <p>{adminOnly ? 'Sign in with an authorized administrator account.' : isSignUp ? 'Create your account and take the next step at your own pace.' : 'Sign in to pick up where your learning left off.'}</p>
        </div>
        {isSignUp && (
          <fieldset className="role-select">
            <legend>I&apos;m here to…</legend>
            <div className="role-choice-grid">
              {([
                { value: 'learner', title: 'Learn something', description: 'Find a tutor who fits' },
                { value: 'tutor', title: 'Teach something', description: 'Meet curious learners' },
              ] as const).map((choice) => (
                <button
                  type="button"
                  key={choice.value}
                  aria-pressed={role === choice.value}
                  className={`role-choice ${role === choice.value ? 'is-selected' : ''}`}
                  onClick={() => setRole(choice.value)}
                >
                  <span className="role-choice-check">{role === choice.value && <Check aria-hidden="true" />}</span>
                  <span><strong>{choice.title}</strong><small>{choice.description}</small></span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <form onSubmit={handleSubmit} className="auth-form">
          {isSignUp && (
            <label className="form-field" htmlFor="name">
              <span>Your name</span>
              <Input id="name" name="name" autoComplete="name" minLength={2} maxLength={80} required placeholder="How should we call you?" onChange={clearMessage} aria-describedby={message ? 'auth-error' : undefined} />
            </label>
          )}
          <label className="form-field" htmlFor="email">
            <span>Email address</span>
            <Input id="email" name="email" type="email" autoComplete="email" maxLength={254} required placeholder="you@example.com" onChange={clearMessage} aria-describedby={message ? 'auth-error' : undefined} />
          </label>
          <label className="form-field" htmlFor="password">
            <span>Password</span>
            <Input id="password" name="password" type="password" autoComplete={isSignUp ? 'new-password' : 'current-password'} minLength={isSignUp ? 12 : 1} maxLength={128} required placeholder={isSignUp ? 'At least 12 characters' : 'Enter your password'} onChange={clearMessage} aria-describedby={message ? 'auth-error' : undefined} />
          </label>
          {message && <p id="auth-error" role="alert" className="form-error">{message}</p>}
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending} className="w-full rounded-full">
            {pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : null}
            {pending ? (isSignUp ? 'Creating your account…' : 'Signing you in…') : (isSignUp ? 'Create account' : 'Sign in')}
            {!pending && <ArrowRight data-icon="inline-end" aria-hidden="true" />}
          </Button>
        </form>
        <p className="auth-switch">
          {adminOnly ? (
            <>Not an administrator? <Link href="/sign-in">User sign in</Link></>
          ) : (
            <>
              {isSignUp ? 'Already have an account?' : 'New to VidyaMitra?'}{' '}
              <Link href={isSignUp ? '/sign-in' : '/sign-up'}>{isSignUp ? 'Sign in' : 'Create an account'}</Link>
              {!isSignUp && <> · <Link href="/admin-login">Administrator sign in</Link></>}
            </>
          )}
        </p>
        <p className="auth-privacy">Your account information is used only to support your learning experience.</p>
      </div>
      <p className="auth-back"><Link href="/">← Back to VidyaMitra</Link></p>
    </div>
  )
}
