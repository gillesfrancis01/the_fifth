const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

const failures = new Map<string, { count: number; resetAt: number }>()

// Best-effort brute-force guard. State lives in this server instance's memory:
// it slows a guessing script down but is not shared across serverless instances.
export function isLoginBlocked(key: string, now = Date.now()): boolean {
  const entry = failures.get(key)
  if (!entry) return false
  if (entry.resetAt <= now) {
    failures.delete(key)
    return false
  }
  return entry.count >= MAX_FAILURES
}

export function recordLoginFailure(key: string, now = Date.now()) {
  const entry = failures.get(key)
  if (!entry || entry.resetAt <= now) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS })
  } else {
    entry.count += 1
  }
}

export function clearLoginFailures(key: string) {
  failures.delete(key)
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return forwarded?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown'
}
