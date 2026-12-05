// Server-only loaders for /admin/statistics (plain module, not a server action: nothing here is
// callable from the browser). Each loader returns null when its source cannot be read, so the page
// can still show everything else.
import Stripe from 'stripe'
import { Query } from 'node-appwrite'
import { createAdminClient } from '../../../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'
import type { PaymentInfo } from '@/utils/statistics'
import { localDay } from '@/utils/statistics'
import { VISIT_COLLECTIONS } from '@/utils/recordVisit'

const MAX_STRIPE_PAYMENTS = 5000

/** Succeeded Stripe payments among `paymentIds`, created since `since`. */
export async function loadStripePayments(paymentIds: string[], since: Date): Promise<Map<string, PaymentInfo> | null> {
  if (!(await requireAdminSession())) return null
  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey || paymentIds.length === 0) return paymentIds.length === 0 ? new Map() : null

  const wanted = new Set(paymentIds)
  const payments = new Map<string, PaymentInfo>()

  try {
    const stripe = new Stripe(secretKey)
    let seen = 0
    for await (const intent of stripe.paymentIntents.list({
      limit: 100,
      created: { gte: Math.floor(since.getTime() / 1000) - 24 * 60 * 60 },
    })) {
      if (++seen > MAX_STRIPE_PAYMENTS) break
      if (intent.status !== 'succeeded' || !wanted.has(intent.id)) continue
      const discount = Number(intent.metadata?.discountCents)
      payments.set(intent.id, {
        id: intent.id,
        amount: intent.amount_received || intent.amount,
        created: intent.created,
        promoCode: intent.metadata?.promoCode || null,
        discountCents: intent.metadata?.discountCents !== undefined && Number.isFinite(discount) ? discount : null,
      })
    }
    return payments
  } catch (error) {
    console.error('Failed to load Stripe payments for statistics', error)
    return null
  }
}

export interface VisitStats {
  days: { day: string; views: number; visitors: number }[]
  pages: { path: string; views: number }[]
  totalViews: number
  totalVisitors: number
  /** First day with data, or null when nothing was counted yet. */
  since: string | null
}

async function listAll(collectionId: string, queries: string[]) {
  const { databases } = await createAdminClient()
  const all: Record<string, unknown>[] = []
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    const pageQueries = [...queries, Query.limit(500)]
    if (cursor) pageQueries.push(Query.cursorAfter(cursor))
    const { documents } = await databases.listDocuments(process.env.NEXT_PUBLIC_DATABASE!, collectionId, pageQueries)
    all.push(...(documents as unknown as Record<string, unknown>[]))
    if (documents.length < 500) break
    cursor = documents[documents.length - 1].$id
  }
  return all
}

/** Daily visits and most viewed pages over the last `dayCount` days (Montréal time). */
export async function loadVisitStats(dayCount: number, now = new Date()): Promise<VisitStats | null> {
  if (!(await requireAdminSession())) return null

  const days: string[] = []
  for (let i = dayCount - 1; i >= 0; i--) days.push(localDay(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)))
  const firstDay = days[0]

  try {
    const [daily, pageViews] = await Promise.all([
      listAll(VISIT_COLLECTIONS.daily, [Query.greaterThanEqual('day', firstDay)]),
      listAll(VISIT_COLLECTIONS.pageViews, [Query.greaterThanEqual('day', firstDay)]),
    ])

    const byDay = new Map(daily.map((doc) => [doc.day as string, doc]))
    const series = days.map((day) => ({
      day,
      views: Number(byDay.get(day)?.views ?? 0),
      visitors: Number(byDay.get(day)?.visitors ?? 0),
    }))

    const viewsByPath = new Map<string, number>()
    pageViews.forEach((doc) => {
      viewsByPath.set(doc.path as string, (viewsByPath.get(doc.path as string) ?? 0) + Number(doc.views ?? 0))
    })

    const dataDays = daily.map((doc) => doc.day as string).sort()

    return {
      days: series,
      pages: [...viewsByPath.entries()].map(([path, views]) => ({ path, views })).sort((a, b) => b.views - a.views),
      totalViews: series.reduce((sum, day) => sum + day.views, 0),
      totalVisitors: series.reduce((sum, day) => sum + day.visitors, 0),
      since: dataDays[0] ?? null,
    }
  } catch (error) {
    console.error('Failed to load visit statistics', error)
    return null
  }
}
