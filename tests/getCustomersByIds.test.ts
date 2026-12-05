import { vi, describe, it, expect, beforeEach } from 'vitest'
import getCustomersByIds from '../src/app/actions/getCustomersByIds'

const listDocuments = vi.fn()
vi.mock('../config/appwrite', () => ({ createAdminClient: () => Promise.resolve({ databases: { listDocuments } }) }))
vi.mock('node-appwrite', () => ({
  Query: { equal: (f: string, v: string[]) => ({ equal: v }), limit: (n: number) => ({ limit: n }) },
}))
vi.mock('@/utils/adminAuth', () => ({ requireAdminSession: () => Promise.resolve(true) }))

describe('getCustomersByIds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('asks Appwrite in batches of at most 100 ids and returns every customer once', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `c${i}`)
    listDocuments.mockImplementation(async (_db: string, _coll: string, queries: { equal?: string[] }[]) => ({
      documents: queries[0].equal!.map((id) => ({ $id: id })),
    }))

    const customers = await getCustomersByIds([...ids, 'c1', 'c2'])

    expect(listDocuments).toHaveBeenCalledTimes(3)
    for (const call of listDocuments.mock.calls) expect(call[2][0].equal.length).toBeLessThanOrEqual(100)
    expect(customers).toHaveLength(250)
  })
})
