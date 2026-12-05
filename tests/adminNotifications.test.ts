import { vi, describe, it, expect, beforeEach } from 'vitest'
import { getAdminNotifications, markNotificationsSeen } from '../src/app/actions/adminNotifications'
import { saveAdminSecurity } from '@/utils/adminSecurity'

let isAdmin = true
let seenAt: string | null = null
const listDocuments = vi.fn()

vi.mock('../config/appwrite', () => ({ createAdminClient: () => Promise.resolve({ databases: { listDocuments } }) }))
vi.mock('node-appwrite', () => ({
  Query: {
    greaterThan: (f: string, v: string) => `greaterThan(${f},${v})`,
    orderDesc: (f: string) => `orderDesc(${f})`,
    limit: (n: number) => `limit(${n})`,
    equal: (f: string, v: unknown) => `equal(${f},${JSON.stringify(v)})`,
  },
}))
vi.mock('@/utils/adminAuth', () => ({ requireAdminSession: () => Promise.resolve(isAdmin) }))
vi.mock('@/utils/adminSecurity', () => ({
  loadAdminSecurity: () => Promise.resolve(seenAt ? { notifications_seen_at: seenAt } : null),
  saveAdminSecurity: vi.fn().mockResolvedValue(undefined),
}))

describe('admin notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isAdmin = true
    seenAt = '2026-12-01T00:00:00.000Z'
    Object.assign(process.env, {
      NEXT_PUBLIC_DATABASE: 'db',
      NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION: 'reservations',
      NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS: 'customers',
      NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS: 'events',
      NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET: 'tickets',
    })
    listDocuments.mockImplementation(async (_db: string, coll: string) => {
      if (coll === 'reservations')
        return { total: 3, documents: [{ $id: 'r1', $createdAt: '2026-12-04T10:00:00Z', customer_ID: 'c1', event_ID: 'e1', ticket_ID: 't1' }] }
      if (coll === 'contacts')
        return { total: 1, documents: [{ $id: 'm1', $createdAt: '2026-12-03T10:00:00Z', name: 'Léa', email: 'lea@example.com', subject: 'Mariage', message: 'Bonjour…' }] }
      if (coll === 'providers') return { total: 2, documents: [{ $id: 'p1', $createdAt: '2026-11-20T10:00:00Z', name: 'DJ Max', specialty: 'DJ' }] }
      if (coll === 'customers') return { documents: [{ $id: 'c1', fullName: 'Marie Tremblay' }] }
      if (coll === 'events') return { documents: [{ $id: 'e1', name: 'Gala' }] }
      if (coll === 'tickets') return { documents: [{ $id: 't1', name: 'VIP' }] }
      return { total: 0, documents: [] }
    })
  })

  it('lists what is new since the last time the admin marked it as seen, plus pending applications', async () => {
    const result = await getAdminNotifications()

    expect(result).toMatchObject({
      since: '2026-12-01T00:00:00.000Z',
      count: 3 + 1 + 2,
      reservations: { total: 3, items: [{ customer: 'Marie Tremblay', event: 'Gala', ticket: 'VIP' }] },
      messages: { total: 1, items: [{ name: 'Léa', subject: 'Mariage' }] },
      providers: { total: 2, items: [{ name: 'DJ Max' }] },
    })
    const reservationQuery = listDocuments.mock.calls.find((call) => call[1] === 'reservations')![2]
    expect(reservationQuery).toContain('greaterThan($createdAt,2026-12-01T00:00:00.000Z)')
    const providerQuery = listDocuments.mock.calls.find((call) => call[1] === 'providers')![2]
    expect(providerQuery).toContain('equal(status,"pending")')
  })

  it('looks back 7 days the first time', async () => {
    seenAt = null

    const result = await getAdminNotifications()

    const days = (Date.now() - Date.parse(result!.since)) / (24 * 60 * 60 * 1000)
    expect(days).toBeGreaterThan(6.9)
    expect(days).toBeLessThan(7.1)
  })

  it('marks everything as seen now', async () => {
    expect(await markNotificationsSeen()).toEqual({ success: true })
    expect(saveAdminSecurity).toHaveBeenCalledWith({ notifications_seen_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) })
  })

  it('returns nothing without an admin session', async () => {
    isAdmin = false

    expect(await getAdminNotifications()).toBeNull()
    expect(await markNotificationsSeen()).toEqual({ success: false })
  })
})
