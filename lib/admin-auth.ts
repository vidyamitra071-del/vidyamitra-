import 'server-only'

const designatedAdminEmail = 'vidyamitra071@gmail.com'

export function isDesignatedAdminEmail(email: string | null | undefined) {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  return Boolean(
    configuredEmail === designatedAdminEmail &&
      email?.trim().toLowerCase() === designatedAdminEmail,
  )
}
