import { vi, describe, it, expect, beforeEach } from 'vitest'
import { validateSiteSettings, phoneHref, DEFAULT_SITE_SETTINGS } from '../src/utils/siteSettingsShared'
import { saveSiteSettings } from '../src/app/actions/siteSettings'
import { loadSiteSettings } from '../src/utils/siteSettings'
import { revalidatePath } from 'next/cache'

let stored: Record<string, unknown> | null = null
let isAdmin = true
const notFound = () => Object.assign(new Error('not found'), { code: 404 })

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({
      databases: {
        getDocument: async () => {
          if (!stored) throw notFound()
          return { $id: 'main', ...stored }
        },
        updateDocument: async (_db: string, _c: string, _id: string, data: Record<string, unknown>) => {
          if (!stored) throw notFound()
          stored = { ...stored, ...data }
        },
        createDocument: async (_db: string, _c: string, _id: string, data: Record<string, unknown>) => {
          stored = { ...data }
        },
      },
    }),
}))
vi.mock('@/utils/adminAuth', () => ({ requireAdminSession: () => Promise.resolve(isAdmin) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

describe('validateSiteSettings', () => {
  it('accepts the defaults', () => {
    expect(validateSiteSettings(DEFAULT_SITE_SETTINGS)).toEqual({ data: DEFAULT_SITE_SETTINGS })
  })

  it.each([
    [{ alertEmail: 'not-an-email' }, 'alertes'],
    [{ contactEmail: '' }, 'contact'],
    [{ contactPhone: 'abc' }, 'téléphone'],
    [{ contactAddress: '  ' }, 'adresse'],
    [{ newsletterDelaySeconds: 601 }, 'délai'],
    [{ newsletterDelaySeconds: -1 }, 'délai'],
    [{ instagramUrl: 'http://instagram.com/x' }, 'Instagram'],
    [{ tiktokUrl: 'javascript:alert(1)' }, 'TikTok'],
  ])('refuses %j', (change, message) => {
    const result = validateSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...change })
    expect('error' in result && result.error).toContain(message)
  })

  it('trims values and allows empty social links and alert email', () => {
    const result = validateSiteSettings({ ...DEFAULT_SITE_SETTINGS, contactEmail: ' a@b.co ', tiktokUrl: '', alertEmail: '' })
    expect(result).toMatchObject({ data: { contactEmail: 'a@b.co', tiktokUrl: '', alertEmail: '' } })
  })
})

describe('phoneHref', () => {
  it('keeps only digits and the plus sign', () => {
    expect(phoneHref('+1 (514) 519 2002')).toBe('tel:+15145192002')
  })
})

describe('site settings storage', () => {
  beforeEach(() => {
    stored = null
    isAdmin = true
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_DATABASE = 'db'
  })

  it('returns the defaults until settings are saved', async () => {
    expect(await loadSiteSettings()).toEqual(DEFAULT_SITE_SETTINGS)
  })

  it('saves the settings, then reads them back and refreshes the public pages', async () => {
    const result = await saveSiteSettings({ ...DEFAULT_SITE_SETTINGS, alertEmail: 'team@thefifthevent.com', newsletterEnabled: false })

    expect(result).toEqual({ success: true })
    expect(stored).toMatchObject({ alert_email: 'team@thefifthevent.com', newsletter_enabled: false })
    expect(await loadSiteSettings()).toMatchObject({ alertEmail: 'team@thefifthevent.com', newsletterEnabled: false })
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('refuses without an admin session', async () => {
    isAdmin = false

    expect(await saveSiteSettings(DEFAULT_SITE_SETTINGS)).toMatchObject({ success: false })
    expect(stored).toBeNull()
  })
})
