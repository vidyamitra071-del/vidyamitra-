import { isIP } from 'node:net'

export function getContactRateLimitIp(
  nodeEnvironment: string | undefined,
  forwardedIp: string | null,
) {
  if (nodeEnvironment !== 'production') return 'development'

  const ip = forwardedIp?.trim()
  return ip && isIP(ip) !== 0 ? ip : null
}
