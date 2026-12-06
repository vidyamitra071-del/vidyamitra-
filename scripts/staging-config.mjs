
const designatedAdminEmail = 'vidyamitra071@gmail.com'
const projectRefPattern = /^[a-z0-9]{20}$/

function requiredValue(env, key) {
  const value = env[key]?.trim()

  if (!value || value.includes('<') || value.includes('>')) {
    throw new Error(`${key} is missing or still a placeholder.`)
  }

  return value
}

function parseUrl(env, key) {
  try {
    return new URL(requiredValue(env, key))
  } catch {
    throw new Error(`${key} is invalid.`)
  }
}

function validateSupabaseJwt(env, key, expectedRef, expectedRole) {
  const token = requiredValue(env, key)
  const parts = token.split('.')

  if (parts.length !== 3) {
    throw new Error(`${key} must be a valid Supabase JWT.`)
  }

  let payload

  try {
    payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    )
  } catch {
    throw new Error(`${key} contains an invalid JWT payload.`)
  }

  if (
    payload.ref !== expectedRef ||
    payload.role !== expectedRole ||
    payload.iss !== 'supabase'
  ) {
    throw new Error(
      `${key} does not belong to the configured staging project or has an unexpected role.`,
    )
  }
}

export function assertStagingEnvironment(env) {
  if (env.APP_ENV !== 'staging') {
    throw new Error('APP_ENV must be staging.')
  }

  const stagingRef = requiredValue(
    env,
    'STAGING_SUPABASE_PROJECT_REF',
  )

  const productionRef = requiredValue(
    env,
    'PRODUCTION_SUPABASE_PROJECT_REF',
  )

  if (
    !projectRefPattern.test(stagingRef) ||
    !projectRefPattern.test(productionRef)
  ) {
    throw new Error(
      'Project references must be 20-character Supabase project refs.',
    )
  }

  if (stagingRef === productionRef) {
    throw new Error(
      'The staging project must be different from the production project.',
    )
  }

  const supabaseUrl = parseUrl(
    env,
    'NEXT_PUBLIC_SUPABASE_URL',
  )

  if (
    supabaseUrl.protocol !== 'https:' ||
    supabaseUrl.hostname !== `${stagingRef}.supabase.co` ||
    supabaseUrl.username ||
    supabaseUrl.password ||
    supabaseUrl.pathname !== '/' ||
    supabaseUrl.search ||
    supabaseUrl.hash
  ) {
    throw new Error(
      'The Supabase URL does not match the staging project reference.',
    )
  }

  const databaseUrl = parseUrl(env, 'DATABASE_URL')

  const directEndpoint =
    databaseUrl.hostname === `db.${stagingRef}.supabase.co` &&
    databaseUrl.username === 'postgres'

  const sessionPoolerEndpoint =
    databaseUrl.hostname ===
      'aws-0-ap-south-1.pooler.supabase.com' &&
    databaseUrl.username === `postgres.${stagingRef}`

  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    (!directEndpoint && !sessionPoolerEndpoint) ||
    databaseUrl.port !== '5432' ||
    databaseUrl.pathname !== '/postgres' ||
    databaseUrl.searchParams.get('sslmode') !== 'require' ||
    !databaseUrl.password
  ) {
    throw new Error(
      'DATABASE_URL must use the staging project direct endpoint or approved staging session pooler with TLS required.',
    )
  }

  validateSupabaseJwt(
    env,
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    stagingRef,
    'anon',
  )

  validateSupabaseJwt(
    env,
    'SUPABASE_SERVICE_ROLE_KEY',
    stagingRef,
    'service_role',
  )

  requiredValue(env, 'CONTACT_HASH_SECRET')

  if (
    env.ADMIN_EMAIL?.trim().toLowerCase() !== designatedAdminEmail
  ) {
    throw new Error(
      'ADMIN_EMAIL must match the designated platform-owner email.',
    )
  }

  return { stagingRef }
}

export function assertStagingOperationApproved(env, operation, args) {
  const approval =
    operation === 'migrate'
      ? 'STAGING_MIGRATIONS_APPROVED'
      : 'STAGING_ADMIN_BOOTSTRAP_APPROVED'

  if (env[approval] !== 'true' || !args.includes('--confirm')) {
    throw new Error(
      `${operation} requires its staging approval flag and --confirm.`,
    )
  }

  if (operation === 'bootstrap-admin') {
    const password = requiredValue(env, 'ADMIN_PASSWORD')

    if (password.length < 12 || password.length > 128) {
      throw new Error(
        'The staging Admin password must be between 12 and 128 characters.',
      )
    }
  }
}
