import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  bulkUpdateProviderApplicationStatus,
  bulkDeleteProviderApplications,
} from '../src/app/actions/adminProviders'
import { sendProviderStatusEmail } from '@/utils/sendProviderEmail'
import { revalidatePath } from 'next/cache'

const mockGetDocument = vi.fn()
const mockUpdateDocument = vi.fn()
const mockDeleteDocument = vi.fn()
let isAdmin = true

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({
      databases: {
        getDocument: mockGetDocument,
        updateDocument: mockUpdateDocument,
        deleteDocument: mockDeleteDocument,
      },
    }),
}))

vi.mock('node-appwrite', () => ({
  ID: { unique: () => 'mock-unique-id' },
  Query: {
    orderDesc: (field: string) => `orderDesc(${field})`,
    limit: (value: number) => `limit(${value})`,
  },
}))

vi.mock('@/utils/sendProviderEmail', () => ({
  sendProviderSubmissionEmails: vi.fn().mockResolvedValue(undefined),
  sendProviderStatusEmail: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/utils/adminAuth', () => ({
  requireAdminSession: () => Promise.resolve(isAdmin),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const providerDoc = (id: string, status: string, eventId: string | null = null) => ({
  $id: id,
  name: `Name ${id}`,
  email: `${id}@example.com`,
  specialty: 'DJ',
  eventId,
  status,
})

// The bulk actions space out emails to stay under Resend's rate limit, so the
// tests run on fake timers and flush them while the action runs.
async function run<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return promise
}

describe('bulk provider actions', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    isAdmin = true
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_DATABASE: 'db',
      NEXT_PUBLIC_APPWRITE_COLLECTION_PROVIDERS: 'providers',
      NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS: 'events',
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    process.env = originalEnv
  })

  describe('bulkUpdateProviderApplicationStatus', () => {
    it('refuses when the admin session is missing', async () => {
      isAdmin = false

      const result = await run(bulkUpdateProviderApplicationStatus(['a'], 'accepted'))

      expect(result.success).toBe(false)
      expect(mockUpdateDocument).not.toHaveBeenCalled()
    })

    it('refuses an empty selection', async () => {
      const result = await run(bulkUpdateProviderApplicationStatus([], 'accepted'))

      expect(result.success).toBe(false)
      expect(mockGetDocument).not.toHaveBeenCalled()
    })

    it('refuses a status other than accepted or rejected', async () => {
      const result = await run(
        bulkUpdateProviderApplicationStatus(['a'], 'pending' as unknown as 'accepted')
      )

      expect(result.success).toBe(false)
      expect(mockUpdateDocument).not.toHaveBeenCalled()
    })

    it('refuses a selection larger than the limit', async () => {
      const ids = Array.from({ length: 201 }, (_, i) => `id-${i}`)

      const result = await run(bulkUpdateProviderApplicationStatus(ids, 'rejected'))

      expect(result.success).toBe(false)
      expect(mockGetDocument).not.toHaveBeenCalled()
    })

    it('updates every selected application and emails each provider once', async () => {
      mockGetDocument.mockImplementation((_db: string, _coll: string, id: string) =>
        Promise.resolve(providerDoc(id, 'pending'))
      )
      mockUpdateDocument.mockImplementation((_db: string, _coll: string, id: string, data: { status: string }) =>
        Promise.resolve(providerDoc(id, data.status))
      )

      const result = await run(bulkUpdateProviderApplicationStatus(['a', 'b', 'a'], 'accepted'))

      expect(result).toMatchObject({ success: true, processed: 2, skipped: 0, failed: 0, emailFailed: 0 })
      expect(mockUpdateDocument).toHaveBeenCalledTimes(2)
      expect(mockUpdateDocument).toHaveBeenCalledWith('db', 'providers', 'a', { status: 'accepted' })
      expect(mockUpdateDocument).toHaveBeenCalledWith('db', 'providers', 'b', { status: 'accepted' })
      expect(sendProviderStatusEmail).toHaveBeenCalledTimes(2)
      expect(sendProviderStatusEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'a@example.com', status: 'accepted', eventName: 'Candidature spontanée' })
      )
      expect(revalidatePath).toHaveBeenCalledWith('/admin/providers')
    })

    it('skips applications already in the requested status without emailing them again', async () => {
      mockGetDocument.mockImplementation((_db: string, _coll: string, id: string) =>
        Promise.resolve(providerDoc(id, id === 'done' ? 'rejected' : 'pending'))
      )
      mockUpdateDocument.mockImplementation((_db: string, _coll: string, id: string, data: { status: string }) =>
        Promise.resolve(providerDoc(id, data.status))
      )

      const result = await run(bulkUpdateProviderApplicationStatus(['done', 'new'], 'rejected'))

      expect(result).toMatchObject({ success: true, processed: 1, skipped: 1 })
      expect(mockUpdateDocument).toHaveBeenCalledTimes(1)
      expect(sendProviderStatusEmail).toHaveBeenCalledTimes(1)
      expect(sendProviderStatusEmail).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com' }))
    })

    it('looks up each event name only once for the whole selection', async () => {
      mockGetDocument.mockImplementation((_db: string, coll: string, id: string) =>
        coll === 'events'
          ? Promise.resolve({ $id: id, name: 'Gala' })
          : Promise.resolve(providerDoc(id, 'pending', 'evt-1'))
      )
      mockUpdateDocument.mockImplementation((_db: string, _coll: string, id: string, data: { status: string }) =>
        Promise.resolve(providerDoc(id, data.status, 'evt-1'))
      )

      await run(bulkUpdateProviderApplicationStatus(['a', 'b', 'c'], 'accepted'))

      const eventLookups = mockGetDocument.mock.calls.filter((call) => call[1] === 'events')
      expect(eventLookups).toHaveLength(1)
      expect(sendProviderStatusEmail).toHaveBeenCalledWith(expect.objectContaining({ eventName: 'Gala' }))
    })

    it('keeps going when one application fails and reports the counts', async () => {
      mockGetDocument.mockImplementation((_db: string, _coll: string, id: string) =>
        id === 'missing' ? Promise.reject(new Error('not found')) : Promise.resolve(providerDoc(id, 'pending'))
      )
      mockUpdateDocument.mockImplementation((_db: string, _coll: string, id: string, data: { status: string }) =>
        Promise.resolve(providerDoc(id, data.status))
      )
      vi.mocked(sendProviderStatusEmail).mockImplementation((payload) =>
        payload.email === 'c@example.com' ? Promise.reject(new Error('rate limited')) : Promise.resolve(undefined)
      )

      const result = await run(bulkUpdateProviderApplicationStatus(['a', 'missing', 'c'], 'accepted'))

      expect(result).toMatchObject({ success: false, processed: 2, failed: 1, emailFailed: 1 })
      expect(mockUpdateDocument).toHaveBeenCalledTimes(2)
    })
  })

  describe('bulkDeleteProviderApplications', () => {
    it('refuses when the admin session is missing', async () => {
      isAdmin = false

      const result = await run(bulkDeleteProviderApplications(['a']))

      expect(result.success).toBe(false)
      expect(mockDeleteDocument).not.toHaveBeenCalled()
    })

    it('refuses an empty selection', async () => {
      const result = await run(bulkDeleteProviderApplications([]))

      expect(result.success).toBe(false)
      expect(mockDeleteDocument).not.toHaveBeenCalled()
    })

    it('deletes every selected application once, without sending any email', async () => {
      mockDeleteDocument.mockResolvedValue(undefined)

      const result = await run(bulkDeleteProviderApplications(['a', 'b', 'b']))

      expect(result).toMatchObject({ success: true, processed: 2, failed: 0 })
      expect(mockDeleteDocument).toHaveBeenCalledTimes(2)
      expect(sendProviderStatusEmail).not.toHaveBeenCalled()
      expect(revalidatePath).toHaveBeenCalledWith('/admin/providers')
    })

    it('keeps going when one deletion fails and reports it', async () => {
      mockDeleteDocument.mockImplementation((_db: string, _coll: string, id: string) =>
        id === 'b' ? Promise.reject(new Error('boom')) : Promise.resolve(undefined)
      )

      const result = await run(bulkDeleteProviderApplications(['a', 'b', 'c']))

      expect(result).toMatchObject({ success: false, processed: 2, failed: 1 })
      expect(mockDeleteDocument).toHaveBeenCalledTimes(3)
    })
  })
})
