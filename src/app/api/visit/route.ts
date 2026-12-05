import { NextResponse } from 'next/server'
import { isValidAdminSession } from '@/utils/adminAuth'
import { clientKey } from '@/utils/loginThrottle'
import { isBot, normalizeVisitPath } from '@/utils/visits'
import { recordVisit } from '@/utils/recordVisit'

// Counts a page view of the public site, without cookies (see docs/superpowers/specs/2026-12-05-admin-statistics-design.md).
// Always answers 204 so the browser gets nothing to act on.
export async function POST(request: Request) {
  const done = () => new NextResponse(null, { status: 204 })

  try {
    const userAgent = request.headers.get('user-agent') ?? ''
    if (isBot(userAgent)) return done()
    if (request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1') return done()

    // Staff browsing the site do not count as visitors.
    const cookieHeader = request.headers.get('cookie') ?? ''
    const adminToken = /(?:^|;\s*)admin-token=([^;]+)/.exec(cookieHeader)?.[1]
    if (adminToken && (await isValidAdminSession(decodeURIComponent(adminToken)))) return done()

    let body: unknown
    try {
      body = JSON.parse(await request.text())
    } catch {
      return done()
    }
    const path = normalizeVisitPath((body as { path?: unknown })?.path)
    if (!path) return done()

    const databaseId = process.env.NEXT_PUBLIC_DATABASE
    const secret = process.env.VISITS_HASH_SECRET || process.env.NEXT_APPWRITE_KEY
    if (!databaseId || !secret) return done()

    await recordVisit({ path, ip: clientKey(request), userAgent, now: new Date(), secret, databaseId })
  } catch (error) {
    console.error('Failed to record visit', error)
  }

  return done()
}
