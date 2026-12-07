// The API route allows Resend up to 10 seconds; leave room for that request
// and its response to complete before treating delivery as timed out.
const welcomeEmailRequestTimeoutMs = 12_000

export async function requestWelcomeEmailBestEffort(
  fetcher: typeof fetch = fetch,
  logger: Pick<Console, 'warn'> = console,
  timeoutMs = welcomeEmailRequestTimeoutMs,
) {
  const controller = new AbortController()
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  try {
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort()
        const error = new Error('Welcome email request timed out.')
        error.name = 'TimeoutError'
        reject(error)
      }, timeoutMs)
    })
    const response = await Promise.race([
      fetcher('/api/auth/welcome-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: controller.signal,
      }),
      timeout,
    ])
    if (!response.ok) {
      logger.warn('[auth] Welcome email request failed', { status: response.status })
    }
  } catch (error) {
    logger.warn('[auth] Welcome email request failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}
