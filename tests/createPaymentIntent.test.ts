import { vi, describe, it, expect, beforeEach } from 'vitest'
import { POST } from '../src/app/actions/create-payment-intent/route'
import { countSoldByTicket } from '../src/utils/ticketAvailability'

const mockCreatePaymentIntent = vi.fn()
const mockGetDocument = vi.fn()
const mockListDocuments = vi.fn()

vi.mock('stripe', () => ({
  default: class {
    paymentIntents = { create: (...args: unknown[]) => mockCreatePaymentIntent(...args) }
  },
}))

vi.mock('../config/appwrite', () => ({
  createAdminClient: () =>
    Promise.resolve({ databases: { getDocument: mockGetDocument, listDocuments: mockListDocuments } }),
}))

vi.mock('node-appwrite', () => ({
  Query: {
    equal: (f: string, v: unknown) => `equal(${f},${JSON.stringify(v)})`,
    limit: (n: number) => `limit(${n})`,
    cursorAfter: (id: string) => `cursorAfter(${id})`,
  },
}))

const FUTURE = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString()
const PAST = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()

const baseBody = {
  ticket: { $id: 'tkt1' },
  name: 'Marie Tremblay',
  email: 'marie@example.com',
  phone: '514 555 0199',
  quantity: 2,
  eventId: 'evt1',
  province: 'QC',
}

let ticketDoc: Record<string, unknown>
let eventDoc: Record<string, unknown>
let reservationPages: { ticket_ID: string; $id: string }[][]

async function call(body: Record<string, unknown>) {
  const res = await POST({ json: async () => body } as never)
  return { status: res.status, data: await res.json() }
}

describe('create-payment-intent only opens payments that can be fulfilled', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET = 'tickets'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS = 'events'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION = 'reservations'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_PROMO_CODES = 'promos'

    ticketDoc = { $id: 'tkt1', price: 30, quantity: 10, available: true, event: 'evt1' }
    eventDoc = { $id: 'evt1', date: FUTURE }
    reservationPages = [[]]

    mockGetDocument.mockImplementation((_db: string, col: string) =>
      Promise.resolve(col === 'tickets' ? ticketDoc : eventDoc)
    )
    mockListDocuments.mockImplementation((_db: string, col: string) => {
      if (col === 'reservations') return Promise.resolve({ documents: reservationPages.shift() ?? [] })
      return Promise.resolve({ documents: [] })
    })
    mockCreatePaymentIntent.mockResolvedValue({ client_secret: 'pi_secret' })
  })

  it('opens a payment with the server-side price, taxes and the buyer in the metadata', async () => {
    const { status, data } = await call(baseBody)

    expect(status).toBe(200)
    expect(data.clientSecret).toBe('pi_secret')
    const args = mockCreatePaymentIntent.mock.calls[0][0]
    expect(args.amount).toBe(Math.round(30 * 2 * 1.14975 * 100))
    expect(args.receipt_email).toBe('marie@example.com')
    expect(args.metadata).toMatchObject({ ticketId: 'tkt1', eventId: 'evt1', email: 'marie@example.com' })
    // Price breakdown kept for the admin statistics.
    expect(args.metadata).toMatchObject({
      subtotalCents: 6000,
      discountCents: 0,
      taxCents: Math.round(60 * 0.14975 * 100),
      province: 'QC',
    })
  })

  it('stores the promo code discount in the payment metadata', async () => {
    mockListDocuments.mockImplementation((_db: string, col: string) =>
      Promise.resolve({
        documents: col === 'promos' ? [{ code: 'NOEL', type: 'percentage', value: 25, active: true }] : [],
      })
    )

    await call({ ...baseBody, promoCode: 'NOEL' })

    const args = mockCreatePaymentIntent.mock.calls.at(-1)![0]
    expect(args.metadata).toMatchObject({ promoCode: 'NOEL', subtotalCents: 6000, discountCents: 1500 })
  })

  it('refuses a ticket that does not belong to the requested event', async () => {
    ticketDoc.event = 'another-event'
    const { status } = await call(baseBody)

    expect(status).toBe(400)
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('refuses an event that is already over', async () => {
    eventDoc.date = PAST
    const { status } = await call(baseBody)

    expect(status).toBe(400)
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('refuses a ticket that is not on sale', async () => {
    ticketDoc.available = false
    expect((await call(baseBody)).status).toBe(400)

    ticketDoc.available = null
    expect((await call(baseBody)).status).toBe(400)
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('refuses more tickets than remain', async () => {
    reservationPages = [Array.from({ length: 9 }, (_, i) => ({ ticket_ID: 'tkt1', $id: `r${i}` }))]
    const { status, data } = await call({ ...baseBody, quantity: 2 })

    expect(status).toBe(400)
    expect(data.error).toMatch(/1/)
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('refuses an invalid quantity', async () => {
    for (const quantity of [0, -3, 1.5, 'abc']) {
      expect((await call({ ...baseBody, quantity })).status).toBe(400)
    }
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('refuses missing or invalid buyer details', async () => {
    expect((await call({ ...baseBody, email: 'not-an-email' })).status).toBe(400)
    expect((await call({ ...baseBody, name: '  ' })).status).toBe(400)
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })

  it('gives a clear 400 when the amount is below the card payment minimum (e.g. free tickets)', async () => {
    ticketDoc.price = 0
    const { status, data } = await call(baseBody)

    expect(status).toBe(400)
    expect(data.error).toBeTruthy()
    expect(mockCreatePaymentIntent).not.toHaveBeenCalled()
  })
})

describe('countSoldByTicket', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION = 'reservations'
  })

  it('counts every reservation across pages, not only the first 25', async () => {
    const page = (n: number, ticket: string, start: number) =>
      Array.from({ length: n }, (_, i) => ({ ticket_ID: ticket, $id: `r${start + i}` }))
    mockListDocuments
      .mockResolvedValueOnce({ documents: page(500, 'A', 0) })
      .mockResolvedValueOnce({ documents: [...page(40, 'A', 500), ...page(10, 'B', 540)] })

    const sold = await countSoldByTicket({ listDocuments: mockListDocuments } as never, 'evt1')

    expect(sold.get('A')).toBe(540)
    expect(sold.get('B')).toBe(10)
    expect(mockListDocuments.mock.calls[1][2]).toContain('cursorAfter(r499)')
  })
})
