import { Query } from 'node-appwrite'
import { createAdminClient } from '../../config/appwrite'
import { localDay } from '@/utils/statistics'
import { dailyDocId, pageViewDocId, visitorMarkId } from '@/utils/visits'

/** Appwrite collections created by scripts/setup-stats-collections.mjs. */
export const VISIT_COLLECTIONS = {
  pageViews: 'site_page_views',
  daily: 'site_visits_daily',
  marks: 'site_visitor_marks',
} as const

type Databases = Awaited<ReturnType<typeof createAdminClient>>['databases']

const errorCode = (error: unknown) => (error as { code?: number })?.code

/**
 * Adds `delta` to the numeric fields of a counter document, creating it when missing.
 * Read-then-write: a hit can be lost if two requests update the same counter at the exact same time.
 */
async function increment(
  databases: Databases,
  databaseId: string,
  collectionId: string,
  documentId: string,
  base: Record<string, string>,
  delta: Record<string, number>
) {
  const add = async () => {
    const current = (await databases.getDocument(databaseId, collectionId, documentId)) as unknown as Record<string, number>
    const next: Record<string, number> = {}
    for (const [field, value] of Object.entries(delta)) next[field] = (Number(current[field]) || 0) + value
    await databases.updateDocument(databaseId, collectionId, documentId, next)
  }

  try {
    await add()
  } catch (error) {
    if (errorCode(error) !== 404) throw error
    try {
      await databases.createDocument(databaseId, collectionId, documentId, { ...base, ...delta })
    } catch (createError) {
      // Created by a concurrent request in the meantime: add to it instead.
      if (errorCode(createError) !== 409) throw createError
      await add()
    }
  }
}

export interface VisitInput {
  path: string
  ip: string
  userAgent: string
  now: Date
  secret: string
  databaseId: string
}

export async function recordVisit({ path, ip, userAgent, now, secret, databaseId }: VisitInput) {
  const { databases } = await createAdminClient()
  const day = localDay(now)

  await increment(databases, databaseId, VISIT_COLLECTIONS.pageViews, pageViewDocId(day, path), { day, path }, { views: 1 })

  let newVisitor = false
  try {
    await databases.createDocument(databaseId, VISIT_COLLECTIONS.marks, visitorMarkId(secret, day, ip, userAgent), { day })
    newVisitor = true
  } catch (error) {
    if (errorCode(error) !== 409) throw error
  }

  await increment(databases, databaseId, VISIT_COLLECTIONS.daily, dailyDocId(day), { day }, {
    views: 1,
    visitors: newVisitor ? 1 : 0,
  })

  // Visitor marks are only needed during their day: on each visit, remove a few from before yesterday,
  // so a mark lives at most about 48 hours.
  try {
    const { documents } = await databases.listDocuments(databaseId, VISIT_COLLECTIONS.marks, [
      Query.lessThan('day', addDays(day, -1)),
      Query.limit(5),
    ])
    await Promise.all(documents.map((doc) => databases.deleteDocument(databaseId, VISIT_COLLECTIONS.marks, doc.$id)))
  } catch (error) {
    console.error('Failed to clean up old visitor marks', error)
  }
}

function addDays(day: string, delta: number) {
  const date = new Date(`${day}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}
