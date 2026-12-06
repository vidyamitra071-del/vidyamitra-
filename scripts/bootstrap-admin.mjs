
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { assertStagingEnvironment, assertStagingOperationApproved } from './staging-config.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const executionAdminApproved =
  process.env.STAGING_ADMIN_BOOTSTRAP_APPROVED === 'true'

const loaded = dotenv.config({
  path: path.join(root, '.env.staging.local'),
  override: true,
})

if (loaded.error) {
  throw new Error('Unable to load .env.staging.local.')
}
if (executionAdminApproved) {
  process.env.STAGING_ADMIN_BOOTSTRAP_APPROVED = 'true'
}
assertStagingEnvironment(process.env)
assertStagingOperationApproved(process.env, 'bootstrap-admin', process.argv.slice(2))

if (process.env.STAGING_ADMIN_BOOTSTRAP_APPROVED !== 'true') {
  throw new Error('Set STAGING_ADMIN_BOOTSTRAP_APPROVED=true only after verifying the staging project.')
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD
const name = process.env.ADMIN_NAME?.trim() || 'VidyaMitra Administrator'
const designatedAdminEmail = 'vidyamitra071@gmail.com'

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Supabase environment variables are missing.')
}

if (email !== designatedAdminEmail) {
  throw new Error('ADMIN_EMAIL must match the designated administrator account.')
}

if (!password || password.length < 12 || password.length > 128) {
  throw new Error('ADMIN_PASSWORD must be between 12 and 128 characters.')
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: admins, error: lookupError } = await supabase
  .from('profiles')
  .select('id')
  .eq('role', 'admin')
  .limit(1)

if (lookupError) throw lookupError

if (admins.length > 0) {
  throw new Error('An administrator already exists. Bootstrap can only be run once.')
}

const { data: created, error: createError } =
  await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role: 'learner' },
  })

if (createError) throw createError

const { data: promoted, error: promoteError } = await supabase
  .from('profiles')
  .update({
    role: 'admin',
    account_status: 'active',
    account_status_reason: null,
  })
  .eq('id', created.user.id)
  .eq('email', email)
  .eq('role', 'learner')
  .select('id')
  .maybeSingle()

if (promoteError || !promoted) {
  const { error: cleanupError } =
    await supabase.auth.admin.deleteUser(created.user.id)

  if (cleanupError) {
    console.error('[bootstrap:admin] Cleanup failed:', cleanupError.name)
  }

  throw promoteError ?? new Error('Admin promotion failed.')
}

// The auth-user trigger creates the new user as a learner before this script
// promotes the profile. Remove that provisional identity so admin accounts
// never retain learner privileges or violate the role-identity invariant.
const { error: learnerIdentityError } = await supabase
  .from('learners')
  .delete()
  .eq('user_id', created.user.id)

if (learnerIdentityError) {
  const { error: cleanupError } = await supabase.auth.admin.deleteUser(created.user.id)
  if (cleanupError) {
    console.error('[bootstrap:admin] Cleanup failed:', cleanupError.name)
  }
  throw new Error('Admin initialization failed while removing the provisional learner identity.')
}

console.log('Administrator initialized.')
