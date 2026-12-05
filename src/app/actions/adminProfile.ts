'use server'

import { cookies } from 'next/headers'
import { ADMIN_COOKIE, adminCookieOptions, getExpectedAdminToken, requireAdminSession, verifyAdminPassword } from '@/utils/adminAuth'
import { hashPassword } from '@/utils/passwordHash'
import { saveAdminSecurity } from '@/utils/adminSecurity'

const MIN_LENGTH = 10

/**
 * Changes the admin password. The new one is stored hashed (scrypt) in Appwrite; every other
 * session is signed out, and this browser gets a fresh session cookie.
 */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return { success: false, error: 'Requête invalide.' }
  }
  if (newPassword.length < MIN_LENGTH) {
    return { success: false, error: `Le nouveau mot de passe doit faire au moins ${MIN_LENGTH} caractères.` }
  }
  if (newPassword.length > 200) {
    return { success: false, error: 'Le nouveau mot de passe est trop long.' }
  }
  if (newPassword === currentPassword) {
    return { success: false, error: 'Le nouveau mot de passe doit être différent de l’actuel.' }
  }

  try {
    if (!(await verifyAdminPassword(currentPassword))) {
      return { success: false, error: 'Le mot de passe actuel est incorrect.' }
    }

    const { hash, salt } = await hashPassword(newPassword)
    await saveAdminSecurity({ password_hash: hash, password_salt: salt })

    const cookieStore = await cookies()
    cookieStore.set(ADMIN_COOKIE, await getExpectedAdminToken(), adminCookieOptions())
    return { success: true }
  } catch (error) {
    console.error('Failed to change admin password', error)
    return { success: false, error: 'Impossible de changer le mot de passe pour le moment.' }
  }
}
