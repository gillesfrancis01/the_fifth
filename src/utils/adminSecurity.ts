import { createAdminClient } from '../../config/appwrite'

/** Appwrite collection and document created by scripts/setup-admin-collections.mjs. Never exposed to the browser. */
export const SECURITY_COLLECTION = 'admin_security'
export const SECURITY_DOCUMENT = 'admin'

export interface AdminSecurity {
  password_hash?: string | null
  password_salt?: string | null
  notifications_seen_at?: string | null
}

const CACHE_MS = 10_000
let cache: { value: AdminSecurity | null; at: number } | null = null

/**
 * The admin security document, or null when it does not exist yet (the password then comes from
 * ADMIN_PASSWORD). Throws when Appwrite cannot be read, so callers fail closed.
 * Cached 10 s per server instance: every admin request checks the session.
 */
export async function loadAdminSecurity(): Promise<AdminSecurity | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  if (!databaseId) throw new Error('NEXT_PUBLIC_DATABASE is not configured')

  const { databases } = await createAdminClient()
  try {
    const doc = (await databases.getDocument(databaseId, SECURITY_COLLECTION, SECURITY_DOCUMENT)) as unknown as AdminSecurity
    cache = { value: doc, at: Date.now() }
    return doc
  } catch (error) {
    if ((error as { code?: number })?.code === 404) {
      cache = { value: null, at: Date.now() }
      return null
    }
    throw error
  }
}

/** Creates or updates the admin security document. */
export async function saveAdminSecurity(changes: AdminSecurity): Promise<void> {
  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  if (!databaseId) throw new Error('NEXT_PUBLIC_DATABASE is not configured')
  const { databases } = await createAdminClient()
  try {
    await databases.updateDocument(databaseId, SECURITY_COLLECTION, SECURITY_DOCUMENT, changes)
  } catch (error) {
    if ((error as { code?: number })?.code !== 404) throw error
    await databases.createDocument(databaseId, SECURITY_COLLECTION, SECURITY_DOCUMENT, changes)
  }
  cache = null
}

export function clearAdminSecurityCache() {
  cache = null
}
