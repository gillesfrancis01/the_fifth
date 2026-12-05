import { vi, describe, it, expect, beforeEach } from 'vitest'
import { searchAdmin } from '../src/app/actions/adminSearch'

let isAdmin = true
const listDocuments = vi.fn()
vi.mock('../config/appwrite', () => ({ createAdminClient: () => Promise.resolve({ databases: { listDocuments } }) }))
vi.mock('node-appwrite', () => ({
  Query: { orderDesc: (f: string) => f, limit: (n: number) => `limit(${n})`, cursorAfter: (id: string) => id },
}))
vi.mock('@/utils/adminAuth', () => ({ requireAdminSession: () => Promise.resolve(isAdmin) }))

describe('searchAdmin', () => {
  beforeEach(() => {
    isAdmin = true
    Object.assign(process.env, {
      NEXT_PUBLIC_DATABASE: 'db',
      NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS: 'events',
      NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS: 'customers',
      NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET: 'tickets',
    })
    listDocuments.mockImplementation(async (_db: string, coll: string) => ({
      documents:
        coll === 'events'
          ? [{ $id: 'e1', name: 'Gala Élysée', date: '2026-12-31' }, { $id: 'e2', name: 'M3 After Party', date: '2026-09-05' }]
          : coll === 'customers'
            ? [
                { $id: 'c1', fullName: 'Hélène Gagnon', email: 'helene@example.com', phone: '+1 514 555 0101' },
                { $id: 'c2', fullName: 'Marc Roy', email: 'marc@gala.ca', phone: '438-555-0199' },
              ]
            : [{ $id: 't1', name: 'VIP Gala', event: 'e1' }],
    }))
  })

  it('finds events, customers and tickets, ignoring case and accents', async () => {
    const results = await searchAdmin('gala')

    expect(results!.events.map((e) => e.id)).toEqual(['e1'])
    expect(results!.customers.map((c) => c.id)).toEqual(['c2']) // email marc@gala.ca
    expect(results!.tickets).toEqual([{ id: 't1', name: 'VIP Gala', event: 'Gala Élysée' }])
    expect((await searchAdmin('helene'))!.customers.map((c) => c.id)).toEqual(['c1'])
    expect((await searchAdmin('elysee'))!.events.map((e) => e.id)).toEqual(['e1'])
  })

  it('finds a customer by phone digits', async () => {
    expect((await searchAdmin('555 0199'))!.customers.map((c) => c.id)).toEqual(['c2'])
  })

  it('needs at least 2 characters and an admin session', async () => {
    expect(await searchAdmin('g')).toEqual({ events: [], customers: [], tickets: [] })
    isAdmin = false
    expect(await searchAdmin('gala')).toBeNull()
  })
})
