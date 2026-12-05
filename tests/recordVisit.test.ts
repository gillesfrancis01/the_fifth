import { vi, describe, it, expect, beforeEach } from 'vitest'
import { recordVisit, VISIT_COLLECTIONS } from '../src/utils/recordVisit'
import { pageViewDocId, dailyDocId, visitorMarkId } from '../src/utils/visits'

const docs = new Map<string, Record<string, unknown>>()
const key = (coll: string, id: string) => `${coll}/${id}`
const notFound = () => Object.assign(new Error('not found'), { code: 404 })
const conflict = () => Object.assign(new Error('exists'), { code: 409 })

const getDocument = vi.fn(async (_db: string, coll: string, id: string) => {
  const doc = docs.get(key(coll, id))
  if (!doc) throw notFound()
  return { $id: id, ...doc }
})
const createDocument = vi.fn(async (_db: string, coll: string, id: string, data: Record<string, unknown>) => {
  if (docs.has(key(coll, id))) throw conflict()
  docs.set(key(coll, id), { ...data })
  return { $id: id, ...data }
})
const updateDocument = vi.fn(async (_db: string, coll: string, id: string, data: Record<string, unknown>) => {
  docs.set(key(coll, id), { ...docs.get(key(coll, id)), ...data })
  return { $id: id }
})
const deleteDocument = vi.fn(async (_db: string, coll: string, id: string) => {
  docs.delete(key(coll, id))
})
const listDocuments = vi.fn(async (_db: string, coll: string) => ({
  documents: [...docs.entries()]
    .filter(([k, d]) => k.startsWith(`${coll}/`) && (d.day as string) < '2026-12-04')
    .slice(0, 5)
    .map(([k, d]) => ({ $id: k.split('/')[1], ...d })),
}))

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({ databases: { getDocument, createDocument, updateDocument, deleteDocument, listDocuments } }),
}))

vi.mock('node-appwrite', () => ({
  Query: {
    lessThan: (field: string, value: string) => `lessThan(${field},${value})`,
    limit: (value: number) => `limit(${value})`,
  },
}))

// 2026-12-05 at 14:00 in Montréal
const now = new Date('2026-12-05T19:00:00.000Z')
const visit = (ip = '203.0.113.7', path = '/gallery') =>
  recordVisit({ path, ip, userAgent: 'Mozilla/5.0 Safari', now, secret: 's3cret', databaseId: 'db' })

describe('recordVisit', () => {
  beforeEach(() => {
    docs.clear()
    vi.clearAllMocks()
  })

  it('counts a page view and a new visitor for the day', async () => {
    await visit()

    expect(docs.get(key(VISIT_COLLECTIONS.pageViews, pageViewDocId('2026-12-05', '/gallery')))).toEqual({
      day: '2026-12-05',
      path: '/gallery',
      views: 1,
    })
    expect(docs.get(key(VISIT_COLLECTIONS.daily, dailyDocId('2026-12-05')))).toEqual({
      day: '2026-12-05',
      views: 1,
      visitors: 1,
    })
  })

  it('counts the same visitor once per day but every page view', async () => {
    await visit()
    await visit('203.0.113.7', '/event')
    await visit()

    expect(docs.get(key(VISIT_COLLECTIONS.pageViews, pageViewDocId('2026-12-05', '/gallery')))!.views).toBe(2)
    expect(docs.get(key(VISIT_COLLECTIONS.daily, dailyDocId('2026-12-05')))).toMatchObject({ views: 3, visitors: 1 })
  })

  it('counts two different visitors', async () => {
    await visit('203.0.113.7')
    await visit('198.51.100.4')

    expect(docs.get(key(VISIT_COLLECTIONS.daily, dailyDocId('2026-12-05')))).toMatchObject({ views: 2, visitors: 2 })
  })

  it('stores only a keyed hash for the visitor, never the IP or browser', async () => {
    await visit()

    const stored = JSON.stringify([...docs.entries()])
    expect(stored).not.toContain('203.0.113.7')
    expect(stored).not.toContain('Safari')
    expect(docs.has(key(VISIT_COLLECTIONS.marks, visitorMarkId('s3cret', '2026-12-05', '203.0.113.7', 'Mozilla/5.0 Safari')))).toBe(true)
  })

  it('deletes visitor marks older than two days', async () => {
    docs.set(key(VISIT_COLLECTIONS.marks, 'vold1'), { day: '2026-12-01' })
    docs.set(key(VISIT_COLLECTIONS.marks, 'vold2'), { day: '2026-12-03' })
    docs.set(key(VISIT_COLLECTIONS.marks, 'vrecent'), { day: '2026-12-04' })

    await visit()

    expect(docs.has(key(VISIT_COLLECTIONS.marks, 'vold1'))).toBe(false)
    expect(docs.has(key(VISIT_COLLECTIONS.marks, 'vold2'))).toBe(false)
    expect(docs.has(key(VISIT_COLLECTIONS.marks, 'vrecent'))).toBe(true)
  })

  it('recovers when another request created the counter at the same time', async () => {
    const id = pageViewDocId('2026-12-05', '/gallery')
    getDocument.mockImplementationOnce(async () => {
      // Simulate the concurrent creation between our read and our create.
      docs.set(key(VISIT_COLLECTIONS.pageViews, id), { day: '2026-12-05', path: '/gallery', views: 4 })
      throw notFound()
    })

    await visit()

    expect(docs.get(key(VISIT_COLLECTIONS.pageViews, id))!.views).toBe(5)
  })
})
