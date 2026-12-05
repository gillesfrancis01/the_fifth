import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  getPortfolio,
  createPortfolioItem,
  updatePortfolioItem,
  deletePortfolioItem,
} from '../src/app/actions/portfolio'
import { revalidatePath } from 'next/cache'

const mockListDocuments = vi.fn()
const mockGetDocument = vi.fn()
const mockCreateDocument = vi.fn()
const mockUpdateDocument = vi.fn()
const mockDeleteDocument = vi.fn()
const mockDeleteFile = vi.fn()
let isAdmin = true

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({
      databases: {
        listDocuments: mockListDocuments,
        getDocument: mockGetDocument,
        createDocument: mockCreateDocument,
        updateDocument: mockUpdateDocument,
        deleteDocument: mockDeleteDocument,
      },
      storage: { deleteFile: mockDeleteFile },
    }),
}))

vi.mock('node-appwrite', () => ({
  ID: { unique: () => 'new-id' },
  Query: {
    orderDesc: (field: string) => `orderDesc(${field})`,
    limit: (value: number) => `limit(${value})`,
  },
}))

vi.mock('@/utils/adminAuth', () => ({
  requireAdminSession: () => Promise.resolve(isAdmin),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

const validInput = {
  name_fr: '  Gala de Noël ',
  name_en: 'Christmas Gala',
  client: '',
  description_fr: 'Une soirée magique.',
  description_en: 'A magical night.',
  image: 'file-123',
}

describe('portfolio actions', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    isAdmin = true
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_DATABASE: 'db',
      NEXT_PUBLIC_APPWRITE_BUCKETS_EVENT: 'bucket',
    }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  describe('getPortfolio', () => {
    it('lists the projects newest first from the portfolio collection', async () => {
      mockListDocuments.mockResolvedValueOnce({ documents: [{ $id: 'p1' }] })

      const items = await getPortfolio()

      expect(items).toEqual([{ $id: 'p1' }])
      expect(mockListDocuments).toHaveBeenCalledWith('db', 'portfolio', [
        'orderDesc($createdAt)',
        'limit(100)',
      ])
    })

    it('uses the collection id from the environment when set', async () => {
      process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_PORTFOLIO = 'custom-portfolio'
      mockListDocuments.mockResolvedValueOnce({ documents: [] })

      await getPortfolio()

      expect(mockListDocuments.mock.calls[0][1]).toBe('custom-portfolio')
    })

    it('returns null when Appwrite fails, so the site can fall back to the built-in projects', async () => {
      mockListDocuments.mockRejectedValueOnce(new Error('collection not found'))

      expect(await getPortfolio()).toBeNull()
    })
  })

  describe('createPortfolioItem', () => {
    it('refuses without an admin session', async () => {
      isAdmin = false

      const result = await createPortfolioItem(validInput)

      expect(result.success).toBe(false)
      expect(mockCreateDocument).not.toHaveBeenCalled()
    })

    it('creates the project with trimmed fields and refreshes the public pages', async () => {
      mockCreateDocument.mockResolvedValueOnce({ $id: 'new-id' })

      const result = await createPortfolioItem(validInput)

      expect(result.success).toBe(true)
      expect(mockCreateDocument).toHaveBeenCalledWith('db', 'portfolio', 'new-id', {
        name_fr: 'Gala de Noël',
        name_en: 'Christmas Gala',
        client: null,
        description_fr: 'Une soirée magique.',
        description_en: 'A magical night.',
        image: 'file-123',
      })
      for (const path of ['/', '/portfolio', '/service', '/admin/portfolio']) {
        expect(revalidatePath).toHaveBeenCalledWith(path)
      }
    })

    it.each([
      ['name_fr', ''],
      ['name_en', '   '],
      ['description_fr', ''],
      ['description_en', ''],
      ['image', ''],
    ])('refuses a project whose %s is empty', async (field, value) => {
      const result = await createPortfolioItem({ ...validInput, [field]: value })

      expect(result.success).toBe(false)
      expect(result.error).toBeTruthy()
      expect(mockCreateDocument).not.toHaveBeenCalled()
    })

    it('refuses a title longer than 200 characters', async () => {
      const result = await createPortfolioItem({ ...validInput, name_en: 'x'.repeat(201) })

      expect(result.success).toBe(false)
      expect(mockCreateDocument).not.toHaveBeenCalled()
    })

    it('refuses a description longer than 2000 characters', async () => {
      const result = await createPortfolioItem({ ...validInput, description_fr: 'x'.repeat(2001) })

      expect(result.success).toBe(false)
      expect(mockCreateDocument).not.toHaveBeenCalled()
    })
  })

  describe('updatePortfolioItem', () => {
    it('refuses without an admin session', async () => {
      isAdmin = false

      const result = await updatePortfolioItem('p1', validInput)

      expect(result.success).toBe(false)
      expect(mockUpdateDocument).not.toHaveBeenCalled()
    })

    it('updates the project and deletes the old image when it was replaced', async () => {
      mockGetDocument.mockResolvedValueOnce({ $id: 'p1', image: 'old-file' })
      mockUpdateDocument.mockResolvedValueOnce({ $id: 'p1' })

      const result = await updatePortfolioItem('p1', { ...validInput, client: ' Maison Laura ' })

      expect(result.success).toBe(true)
      expect(mockUpdateDocument).toHaveBeenCalledWith(
        'db',
        'portfolio',
        'p1',
        expect.objectContaining({ client: 'Maison Laura', image: 'file-123' })
      )
      expect(mockDeleteFile).toHaveBeenCalledWith('bucket', 'old-file')
    })

    it('keeps the image file when it did not change', async () => {
      mockGetDocument.mockResolvedValueOnce({ $id: 'p1', image: 'file-123' })
      mockUpdateDocument.mockResolvedValueOnce({ $id: 'p1' })

      await updatePortfolioItem('p1', validInput)

      expect(mockDeleteFile).not.toHaveBeenCalled()
    })

    it('refuses invalid fields without touching the database', async () => {
      const result = await updatePortfolioItem('p1', { ...validInput, name_fr: '' })

      expect(result.success).toBe(false)
      expect(mockUpdateDocument).not.toHaveBeenCalled()
    })
  })

  describe('deletePortfolioItem', () => {
    it('refuses without an admin session', async () => {
      isAdmin = false

      const result = await deletePortfolioItem('p1')

      expect(result.success).toBe(false)
      expect(mockDeleteDocument).not.toHaveBeenCalled()
    })

    it('deletes the project and its image file', async () => {
      mockGetDocument.mockResolvedValueOnce({ $id: 'p1', image: 'file-9' })
      mockDeleteDocument.mockResolvedValueOnce(undefined)

      const result = await deletePortfolioItem('p1')

      expect(result.success).toBe(true)
      expect(mockDeleteDocument).toHaveBeenCalledWith('db', 'portfolio', 'p1')
      expect(mockDeleteFile).toHaveBeenCalledWith('bucket', 'file-9')
      expect(revalidatePath).toHaveBeenCalledWith('/portfolio')
    })

    it('still succeeds when the image file cannot be deleted', async () => {
      mockGetDocument.mockResolvedValueOnce({ $id: 'p1', image: 'file-9' })
      mockDeleteDocument.mockResolvedValueOnce(undefined)
      mockDeleteFile.mockRejectedValueOnce(new Error('already gone'))

      const result = await deletePortfolioItem('p1')

      expect(result.success).toBe(true)
    })

    it('never tries to delete a site path such as /event1.png from storage', async () => {
      mockGetDocument.mockResolvedValueOnce({ $id: 'p1', image: '/event1.png' })
      mockDeleteDocument.mockResolvedValueOnce(undefined)

      await deletePortfolioItem('p1')

      expect(mockDeleteFile).not.toHaveBeenCalled()
    })
  })
})
