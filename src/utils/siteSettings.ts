import { createAdminClient } from '../../config/appwrite'
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from '@/utils/siteSettingsShared'

/** Appwrite collection and document created by scripts/setup-admin-collections.mjs. */
export const SETTINGS_COLLECTION = 'site_settings'
export const SETTINGS_DOCUMENT = 'main'

/** Stored attribute name for each setting. */
export const SETTINGS_FIELDS: Record<keyof SiteSettings, string> = {
  alertEmail: 'alert_email',
  newsletterEnabled: 'newsletter_enabled',
  newsletterDelaySeconds: 'newsletter_delay_seconds',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  contactAddress: 'contact_address',
  facebookUrl: 'facebook_url',
  instagramUrl: 'instagram_url',
  youtubeUrl: 'youtube_url',
  tiktokUrl: 'tiktok_url',
}

export function toDocument(settings: SiteSettings): Record<string, string | number | boolean> {
  return Object.fromEntries(
    (Object.keys(SETTINGS_FIELDS) as (keyof SiteSettings)[]).map((key) => [SETTINGS_FIELDS[key], settings[key]])
  )
}

/** Current settings; the defaults for anything not saved yet, or when Appwrite cannot be read. */
export async function loadSiteSettings(): Promise<SiteSettings> {
  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  if (!databaseId) return DEFAULT_SITE_SETTINGS
  try {
    const { databases } = await createAdminClient()
    const doc = (await databases.getDocument(databaseId, SETTINGS_COLLECTION, SETTINGS_DOCUMENT)) as unknown as Record<
      string,
      unknown
    >
    const settings = { ...DEFAULT_SITE_SETTINGS }
    for (const key of Object.keys(SETTINGS_FIELDS) as (keyof SiteSettings)[]) {
      const value = doc[SETTINGS_FIELDS[key]]
      if (value !== null && value !== undefined) (settings as Record<string, unknown>)[key] = value
    }
    return settings
  } catch (error) {
    if ((error as { code?: number })?.code !== 404) console.error('Failed to load site settings', error)
    return DEFAULT_SITE_SETTINGS
  }
}

/** Where contact messages and provider applications are sent. */
export async function getAlertEmail(fallback: string): Promise<string> {
  const { alertEmail } = await loadSiteSettings()
  return alertEmail || fallback
}
