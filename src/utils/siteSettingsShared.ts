// Site settings edited in /admin/settings. Shared by server and client code (no secrets here).

export interface SiteSettings {
  /** Address that receives contact messages and provider applications. Empty = the sender address. */
  alertEmail: string
  newsletterEnabled: boolean
  /** Seconds before the newsletter pop-up opens on a first visit. */
  newsletterDelaySeconds: number
  contactEmail: string
  contactPhone: string
  contactAddress: string
  facebookUrl: string
  instagramUrl: string
  youtubeUrl: string
  tiktokUrl: string
}

// The values that were hard-coded in the site before the settings page existed.
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  alertEmail: '',
  newsletterEnabled: true,
  newsletterDelaySeconds: 5,
  contactEmail: 'info@thefifthevent.com',
  contactPhone: '+1 (514) 519 2002',
  contactAddress: '738 Rue St-Paul O, Montreal QC, H3C 0N5',
  facebookUrl: 'https://www.facebook.com/profile.php?id=61555262770004',
  instagramUrl: 'https://www.instagram.com/the_fifth_event/',
  youtubeUrl: 'https://www.youtube.com/@THEFIFTHEVENT',
  tiktokUrl: '',
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** "tel:" link for a displayed phone number, e.g. "+1 (514) 519 2002" -> "tel:+15145192002". */
export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

/** Checks and normalises settings sent by the admin form. */
export function validateSiteSettings(input: Partial<SiteSettings>): { data: SiteSettings } | { error: string } {
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
  const url = (value: unknown) => text(value, 500)

  const data: SiteSettings = {
    alertEmail: text(input.alertEmail, 320),
    newsletterEnabled: input.newsletterEnabled !== false,
    newsletterDelaySeconds: Math.round(Number(input.newsletterDelaySeconds)),
    contactEmail: text(input.contactEmail, 320),
    contactPhone: text(input.contactPhone, 40),
    contactAddress: text(input.contactAddress, 300),
    facebookUrl: url(input.facebookUrl),
    instagramUrl: url(input.instagramUrl),
    youtubeUrl: url(input.youtubeUrl),
    tiktokUrl: url(input.tiktokUrl),
  }

  if (data.alertEmail && !EMAIL.test(data.alertEmail)) return { error: 'Le courriel des alertes n’est pas valide.' }
  if (!data.contactEmail || !EMAIL.test(data.contactEmail)) return { error: 'Le courriel de contact n’est pas valide.' }
  if (!data.contactPhone || phoneHref(data.contactPhone).length < 8) return { error: 'Le téléphone n’est pas valide.' }
  if (!data.contactAddress) return { error: 'L’adresse est obligatoire.' }
  if (!Number.isFinite(data.newsletterDelaySeconds) || data.newsletterDelaySeconds < 0 || data.newsletterDelaySeconds > 600) {
    return { error: 'Le délai de la fenêtre infolettre doit être entre 0 et 600 secondes.' }
  }
  for (const [label, value] of [
    ['Facebook', data.facebookUrl],
    ['Instagram', data.instagramUrl],
    ['YouTube', data.youtubeUrl],
    ['TikTok', data.tiktokUrl],
  ] as const) {
    if (value && !/^https:\/\/[^\s]+$/.test(value)) return { error: `Le lien ${label} doit commencer par https://` }
  }

  return { data }
}
