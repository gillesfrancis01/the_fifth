import { createHash, createHmac } from 'crypto'
import { cookies } from 'next/headers'
import { safeEqual } from '@/utils/safeCompare'
import { verifyPassword } from '@/utils/passwordHash'
import { loadAdminSecurity } from '@/utils/adminSecurity'

export const ADMIN_COOKIE = 'admin-token'

export function adminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 8,
    path: '/',
  }
}

function sessionKey(): string {
  const key = process.env.ADMIN_SESSION_SECRET || process.env.SCANNER_SESSION_SECRET || process.env.ADMIN_PASSWORD
  if (!key) throw new Error('No secret configured to sign admin sessions')
  return key
}

/**
 * The value of the admin session cookie.
 * - Before the password is changed in the admin: sha256(ADMIN_PASSWORD), as before.
 * - After: a keyed hash of the stored password hash. Changing the password changes the token,
 *   which signs out every other session.
 */
export async function getExpectedAdminToken(): Promise<string> {
  const security = await loadAdminSecurity()
  if (security?.password_hash) {
    return createHmac('sha256', sessionKey()).update(`admin:${security.password_hash}`).digest('hex')
  }

  const password = process.env.ADMIN_PASSWORD
  if (!password) {
    throw new Error('ADMIN_PASSWORD is not configured')
  }
  return createHash('sha256').update(password).digest('hex')
}

/** Checks a password typed by the admin against the stored one, or ADMIN_PASSWORD when none is stored. */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  const security = await loadAdminSecurity()
  if (security?.password_hash && security.password_salt) {
    return verifyPassword(password, security.password_hash, security.password_salt)
  }
  const expected = process.env.ADMIN_PASSWORD
  return Boolean(expected) && safeEqual(password, expected!)
}

export async function isValidAdminSession(token: string | undefined): Promise<boolean> {
  if (!token) {
    return false
  }

  try {
    return safeEqual(token, await getExpectedAdminToken())
  } catch (error) {
    // Includes Appwrite being unreachable: fail closed.
    console.error('Unable to validate admin session:', error)
    return false
  }
}

// Server Actions are callable HTTP endpoints regardless of which page renders
// them, so every admin-only action must check this itself — page-level
// redirects in src/app/admin/(protected)/layout.tsx do not protect them.
export async function requireAdminSession(): Promise<boolean> {
  const cookieStore = await cookies()
  return isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value)
}
