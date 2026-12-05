import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createHash } from 'crypto'
import { changeAdminPassword } from '../src/app/actions/adminProfile'
import { getExpectedAdminToken, isValidAdminSession, verifyAdminPassword } from '../src/utils/adminAuth'
import { clearAdminSecurityCache } from '../src/utils/adminSecurity'

// In-memory Appwrite document store for the admin_security collection.
let securityDoc: Record<string, unknown> | null = null
let appwriteDown = false
const notFound = () => Object.assign(new Error('not found'), { code: 404 })

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({
      databases: {
        getDocument: async () => {
          if (appwriteDown) throw new Error('network')
          if (!securityDoc) throw notFound()
          return { $id: 'admin', ...securityDoc }
        },
        updateDocument: async (_db: string, _coll: string, _id: string, data: Record<string, unknown>) => {
          if (!securityDoc) throw notFound()
          securityDoc = { ...securityDoc, ...data }
        },
        createDocument: async (_db: string, _coll: string, _id: string, data: Record<string, unknown>) => {
          securityDoc = { ...data }
        },
      },
    }),
}))

// Cookie jar shared by cookies() in the actions.
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}))

const envToken = () => createHash('sha256').update('env-password-1').digest('hex')

describe('admin password', () => {
  beforeEach(async () => {
    securityDoc = null
    appwriteDown = false
    jar.clear()
    clearAdminSecurityCache()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.ADMIN_PASSWORD = 'env-password-1'
    process.env.SCANNER_SESSION_SECRET = 'session-secret'
    jar.set('admin-token', envToken())
  })

  it('uses ADMIN_PASSWORD and the old token format until a password is saved', async () => {
    expect(await verifyAdminPassword('env-password-1')).toBe(true)
    expect(await verifyAdminPassword('nope')).toBe(false)
    expect(await getExpectedAdminToken()).toBe(envToken())
  })

  it('changes the password, signs out other sessions and keeps this browser signed in', async () => {
    const result = await changeAdminPassword('env-password-1', 'a brand new passphrase')

    expect(result).toEqual({ success: true })
    expect(securityDoc).toMatchObject({ password_hash: expect.any(String), password_salt: expect.any(String) })
    expect(JSON.stringify(securityDoc)).not.toContain('a brand new passphrase')

    // The old password and every old session stop working.
    expect(await verifyAdminPassword('env-password-1')).toBe(false)
    expect(await isValidAdminSession(envToken())).toBe(false)
    // The new password works and this browser received a valid new cookie.
    expect(await verifyAdminPassword('a brand new passphrase')).toBe(true)
    expect(jar.get('admin-token')).not.toBe(envToken())
    expect(await isValidAdminSession(jar.get('admin-token'))).toBe(true)
  })

  it.each([
    ['a wrong current password', 'wrong', 'a brand new passphrase', 'incorrect'],
    ['a too short new password', 'env-password-1', 'short', 'au moins 10'],
    ['the same password', 'env-password-1', 'env-password-1', 'différent'],
  ])('refuses %s', async (_label, current, next, message) => {
    const result = await changeAdminPassword(current, next)

    expect(result.success).toBe(false)
    expect(result.error).toContain(message)
    expect(securityDoc).toBeNull()
  })

  it('refuses without a valid admin session', async () => {
    jar.set('admin-token', 'forged')

    const result = await changeAdminPassword('env-password-1', 'a brand new passphrase')

    expect(result).toMatchObject({ success: false, error: 'Non autorisé.' })
  })

  it('fails closed when Appwrite cannot be read', async () => {
    appwriteDown = true

    expect(await isValidAdminSession(envToken())).toBe(false)
  })
})
