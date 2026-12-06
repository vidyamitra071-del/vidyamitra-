export type WelcomeEmailPhase =
  | 'ledger-insert'
  | 'ledger-retry-update'
  | 'resend-api-request'
  | 'final-ledger-update'

function safeName(value: unknown) {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value)
    ? value
    : 'UnknownError'
}

function findSafePostgresMetadata(error: unknown) {
  let current: unknown = error
  let pgCode: string | undefined
  let constraint: string | undefined
  for (let depth = 0; depth < 3 && current && typeof current === 'object'; depth += 1) {
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown }
    if (!pgCode && typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)) {
      pgCode = candidate.code
    }
    if (!constraint && typeof candidate.constraint === 'string'
      && /^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(candidate.constraint)
    ) {
      constraint = candidate.constraint
    }
    if (pgCode && constraint) break
    current = candidate.cause
  }
  return { pgCode, constraint }
}

export function getWelcomeEmailDiagnostic(error: unknown, phase: WelcomeEmailPhase) {
  const errorName = error instanceof Error ? safeName(error.name) : 'UnknownError'
  return {
    phase,
    errorName,
    ...findSafePostgresMetadata(error),
  }
}
