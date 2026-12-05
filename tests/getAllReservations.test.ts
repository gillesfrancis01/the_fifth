import { vi, describe, it, expect, beforeEach } from 'vitest'
import getAllReservations from '../src/app/actions/getAllReservations'

const listDocuments = vi.fn()
vi.mock('../config/appwrite', () => ({ createAdminClient: () => Promise.resolve({ databases: { listDocuments } }) }))
vi.mock('node-appwrite', () => ({
  Query: {
    orderDesc: (f: string) => `orderDesc(${f})`,
    limit: (n: number) => `limit(${n})`,
    cursorAfter: (id: string) => `cursorAfter(${id})`,
  },
}))
vi.mock('@/utils/adminAuth', () => ({ requireAdminSession: () => Promise.resolve(true) }))

const page = (from: number, count: number) => ({
  documents: Array.from({ length: count }, (_, i) => ({ $id: `r${from + i}` })),
})

describe('getAllReservations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('pages through every reservation instead of stopping at the first page', async () => {
    listDocuments.mockResolvedValueOnce(page(0, 500)).mockResolvedValueOnce(page(500, 259))

    const reservations = await getAllReservations()

    expect(reservations).toHaveLength(759)
    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[1][2]).toContain('cursorAfter(r499)')
  })
})
