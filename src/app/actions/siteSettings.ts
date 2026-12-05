'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'
import { validateSiteSettings, type SiteSettings } from '@/utils/siteSettingsShared'
import { SETTINGS_COLLECTION, SETTINGS_DOCUMENT, toDocument } from '@/utils/siteSettings'

export async function saveSiteSettings(input: Partial<SiteSettings>): Promise<{ success: boolean; error?: string }> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const validated = validateSiteSettings(input)
  if ('error' in validated) return { success: false, error: validated.error }

  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  if (!databaseId) return { success: false, error: "Configuration d'Appwrite manquante." }

  try {
    const { databases } = await createAdminClient()
    const data = toDocument(validated.data)
    try {
      await databases.updateDocument(databaseId, SETTINGS_COLLECTION, SETTINGS_DOCUMENT, data)
    } catch (error) {
      if ((error as { code?: number })?.code !== 404) throw error
      await databases.createDocument(databaseId, SETTINGS_COLLECTION, SETTINGS_DOCUMENT, data)
    }
    // Contact details and the newsletter pop-up appear on every public page.
    revalidatePath('/', 'layout')
    return { success: true }
  } catch (error) {
    console.error('Failed to save site settings', error)
    return { success: false, error: 'Impossible d’enregistrer les réglages.' }
  }
}
