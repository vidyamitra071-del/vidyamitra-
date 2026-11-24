import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getActiveUser } from '@/lib/auth-server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

const passwordSchema = z.object({
  password: z.string().min(12).max(128),
}).strict()

export async function PATCH(request: Request) {
  const currentUser = await getActiveUser()
  if (!currentUser) return NextResponse.json({ error: 'Sign in to change your password.' }, { status: 401 })

  const parsed = passwordSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Use a password between 12 and 128 characters.' }, { status: 400 })

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    console.error('[auth] Password update failed', { error: error.name, status: error.status })
    return NextResponse.json(
      { error: error.status && error.status >= 500 ? 'Password service is temporarily unavailable.' : 'We could not update your password. Sign in again and retry.' },
      { status: error.status && error.status >= 500 ? 503 : 400 },
    )
  }
  return NextResponse.json({ ok: true })
}
