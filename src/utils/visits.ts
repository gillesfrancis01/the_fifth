import { createHash, createHmac } from 'crypto'

const BOT_PATTERN =
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|lighthouse|pagespeed|curl|wget|python|node-fetch|axios|go-http|java\/|monitor|uptime/i

/** Requests that should not count as a visit (crawlers, link previews, scripts). */
export function isBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent)
}

// Only real public pages are counted, so nobody can fill the database with made-up paths.
const PUBLIC_PAGES = new Set([
  '/',
  '/about',
  '/service',
  '/gallery',
  '/portfolio',
  '/event',
  '/contact',
  '/devenir-prestataire',
  '/privacy-policy',
  '/refund-policy',
  '/success',
])
const PUBLIC_DETAIL_PAGE = /^\/(service|event)\/[A-Za-z0-9_-]{1,40}$/

/** The public page path to count, or null when it should not be counted. */
export function normalizeVisitPath(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.length > 300) return null
  let path = raw.split(/[?#]/)[0]
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return PUBLIC_PAGES.has(path) || PUBLIC_DETAIL_PAGE.test(path) ? path : null
}

const compactDay = (day: string) => day.replace(/-/g, '')

/** One counter document per day and page. */
export function pageViewDocId(day: string, path: string): string {
  return `p_${compactDay(day)}_${createHash('sha256').update(path).digest('hex').slice(0, 20)}`
}

/** One counter document per day for the whole site. */
export function dailyDocId(day: string): string {
  return `d_${compactDay(day)}`
}

/**
 * Identifies a visitor for one day without storing who they are: a keyed hash of the day, IP and browser.
 * The IP is never stored, the mark changes every day and is deleted after about 48 hours.
 */
export function visitorMarkId(secret: string, day: string, ip: string, userAgent: string): string {
  const digest = createHmac('sha256', secret).update(`${day}|${ip}|${userAgent}`).digest('hex').slice(0, 32)
  return `v${digest}`
}
