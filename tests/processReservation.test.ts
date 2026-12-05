import { vi, describe, it, expect, beforeEach } from 'vitest'
import { processReservation } from '../src/app/actions/processReservation'
import { upsertAppwriteCustomer } from '../src/app/actions/upsertAppwriteCustomer'

const mockRetrievePaymentIntent = vi.fn()
const mockCreateDocument = vi.fn()
const mockListDocuments = vi.fn()
const mockGetDocument = vi.fn()
const mockUpdateDocument = vi.fn()
const mockSendTicketEmail = vi.fn()

vi.mock('stripe', () => ({
  default: class {
    paymentIntents = { retrieve: (...args: unknown[]) => mockRetrievePaymentIntent(...args) }
  },
}))

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({
      databases: {
        createDocument: mockCreateDocument,
        listDocuments: mockListDocuments,
        getDocument: mockGetDocument,
        updateDocument: mockUpdateDocument,
      },
    }),
}))

vi.mock('node-appwrite', () => ({ ID: { unique: () => 'unique-id' } }))
vi.mock('appwrite', () => ({ Query: { equal: (f: string, v: string) => `equal(${f},${v})` } }))
vi.mock('@/utils/brevo', () => ({ syncContactToBrevo: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/sendTicketEmail', () => ({
  sendTicketConfirmationEmail: (...args: unknown[]) => mockSendTicketEmail(...args),
}))

const request = {
  fullName: 'Marie Tremblay',
  email: 'marie@example.com',
  phone: '514 555 0199',
  eventId: 'evt1',
  ticketId: 'tkt1',
  paymentIntent: 'pi_3Abc123',
  quantity: 2,
}

function paidIntent(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pi_3Abc123',
    status: 'succeeded',
    receipt_email: 'marie@example.com',
    metadata: { ticketId: 'tkt1', eventId: 'evt1', quantity: '2', name: 'Marie Tremblay', phone: '514 555 0199' },
    ...overrides,
  }
}

describe('processReservation: only fulfils real, matching payments', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS = 'customers'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION = 'reservations'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS = 'events'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET = 'tickets'
    mockRetrievePaymentIntent.mockResolvedValue(paidIntent())
    mockListDocuments.mockResolvedValue({ documents: [] })
    mockCreateDocument.mockImplementation((_db: string, _col: string, id: string) => Promise.resolve({ $id: id }))
    mockGetDocument.mockResolvedValue({ $id: 'x', name: 'Event' })
    mockSendTicketEmail.mockResolvedValue(undefined)
  })

  it('creates the reservations for a succeeded payment that matches the request', async () => {
    const result = await processReservation(request)

    expect(result.success).toBe(true)
    const reservationCalls = mockCreateDocument.mock.calls.filter((c) => c[1] === 'reservations')
    expect(reservationCalls).toHaveLength(2)
  })

  it('rejects a request with no payment intent and creates nothing', async () => {
    const result = await processReservation({ ...request, paymentIntent: '' })

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
    expect(mockSendTicketEmail).not.toHaveBeenCalled()
  })

  it('rejects when Stripe cannot confirm the payment (fails closed)', async () => {
    mockRetrievePaymentIntent.mockRejectedValue(new Error('Stripe unavailable'))

    const result = await processReservation(request)

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })

  it('rejects a payment that has not succeeded', async () => {
    mockRetrievePaymentIntent.mockResolvedValue(paidIntent({ status: 'requires_payment_method' }))

    const result = await processReservation(request)

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })

  it('rejects a payment reused for a different ticket', async () => {
    const result = await processReservation({ ...request, ticketId: 'tkt-vip' })

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })

  it('rejects a payment reused for a different event', async () => {
    const result = await processReservation({ ...request, eventId: 'evt-other' })

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })

  it('rejects a payment reused for more tickets than were paid', async () => {
    const result = await processReservation({ ...request, quantity: 10 })

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })

  it('rejects a payment reused with another buyer’s email', async () => {
    const result = await processReservation({ ...request, email: 'someone-else@example.com' })

    expect(result.success).toBe(false)
    expect(mockCreateDocument).not.toHaveBeenCalled()
  })
})

describe('upsertAppwriteCustomer: one payment fulfils once', () => {
  const base = {
    fullName: 'Marie Tremblay',
    email: 'marie@example.com',
    phone: '514 555 0199',
    eventId: 'evt1',
    ticketId: 'tkt1',
    paymentIntent: 'pi_3Abc123',
    quantity: 2,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS = 'customers'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION = 'reservations'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS = 'events'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET = 'tickets'
    mockListDocuments.mockResolvedValue({ documents: [] })
    mockGetDocument.mockResolvedValue({ $id: 'x', name: 'Event' })
    mockSendTicketEmail.mockResolvedValue(undefined)
  })

  it('derives the reservation ids from the payment, so Appwrite itself refuses duplicates', async () => {
    mockCreateDocument.mockImplementation((_db: string, _col: string, id: string) => Promise.resolve({ $id: id }))

    await upsertAppwriteCustomer(base)

    const ids = mockCreateDocument.mock.calls.filter((c) => c[1] === 'reservations').map((c) => c[2])
    expect(ids).toEqual(['pi_3Abc123_0', 'pi_3Abc123_1'])
  })

  it('creates nothing and sends no email when the payment was already fulfilled', async () => {
    mockCreateDocument.mockImplementation((_db: string, col: string, id: string) =>
      col === 'reservations' ? Promise.reject(Object.assign(new Error('exists'), { code: 409 })) : Promise.resolve({ $id: id })
    )

    await expect(upsertAppwriteCustomer(base)).resolves.not.toThrow()
    expect(mockSendTicketEmail).not.toHaveBeenCalled()
  })

  it('gives manual (admin) bookings unique ids, since they have no payment', async () => {
    mockCreateDocument.mockImplementation((_db: string, _col: string, id: string) => Promise.resolve({ $id: id }))

    await upsertAppwriteCustomer({ ...base, paymentIntent: 'Ajout manuel (admin)' })

    const ids = mockCreateDocument.mock.calls.filter((c) => c[1] === 'reservations').map((c) => c[2])
    expect(ids).toEqual(['unique-id', 'unique-id'])
  })
})
