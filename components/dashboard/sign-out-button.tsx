'use client'

import { useState, useTransition } from 'react'
import { LogOut } from 'lucide-react'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'

export function SignOutButton({
  redirectTo = '/',
  label = 'Sign out',
}: {
  redirectTo?: string
  label?: string
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  function handleSignOut() {
    setError('')
    startTransition(async () => {
      try {
        const { error: signOutError } = await createSupabaseBrowserClient().auth.signOut()
        if (signOutError) {
          setError('We could not sign you out. Please try again.')
          return
        }
        window.location.replace(redirectTo)
      } catch {
        setError('We could not sign you out. Please try again.')
      }
    })
  }

  return (
    <div className="signout-control">
      {error && <p id="sign-out-error" role="alert" className="form-error signout-error">{error}</p>}
      <button
        type="button"
        onClick={handleSignOut}
        disabled={pending}
        aria-busy={pending}
        aria-describedby={error ? 'sign-out-error' : undefined}
        className="signout-button"
      >
        <LogOut aria-hidden="true" />
        <span>{pending ? 'Signing out…' : label}</span>
      </button>
    </div>
  )
}
