import { describe, it, expect } from 'vitest'
import { computeStatistics, weekStart, type PaymentInfo } from '../src/utils/statistics'
import type { events as Event, Reservation, TicketWithAvailability, PromoCode } from '../src/types'

const event = (id: string, date = '2026-12-31T22:00:00.000Z') => ({ $id: id, name: `Event ${id}`, date }) as unknown as Event

const ticket = (id: string, price: number, quantity = 100): TicketWithAvailability =>
  ({ $id: id, name: `Ticket ${id}`, price, quantity, available: true, advantages: [], sold: 0, remaining: quantity }) as TicketWithAvailability

let seq = 0
const reservation = (eventId: string, ticketId: string, paymentIntent: string, extra: Partial<Reservation> = {}): Reservation => ({
  $id: `r${++seq}`,
  status: '',
  customer_ID: 'c1',
  event_ID: eventId,
  ticket_ID: ticketId,
  paymentIntent,
  available: true,
  $createdAt: '2026-11-10T15:00:00.000Z',
  ...extra,
})

const payment = (id: string, amount: number, extra: Partial<PaymentInfo> = {}): PaymentInfo => ({
  id,
  amount,
  created: Date.parse('2026-11-10T15:00:00.000Z') / 1000,
  promoCode: null,
  ...extra,
})

const base = () => {
  const events = [event('e1'), event('e2', '2026-10-01T22:00:00.000Z')]
  const ticketsByEvent = new Map([
    ['e1', [ticket('t-std', 20, 100), ticket('t-vip', 50, 10)]],
    ['e2', [ticket('t-e2', 30, 50)]],
  ])
  return { events, ticketsByEvent }
}

describe('computeStatistics', () => {
  it('separates tickets sold online from tickets added by hand, and counts scans at the door', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [
      reservation('e1', 't-std', 'pi_A'),
      reservation('e1', 't-std', 'pi_A', { available: false }),
      reservation('e1', 't-vip', 'pi_B', { available: false }),
      reservation('e1', 't-std', 'Ajout manuel'),
    ]
    const payments = new Map([
      ['pi_A', payment('pi_A', 4599)],
      ['pi_B', payment('pi_B', 5749)],
    ])

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments, promoCodes: [] })
    const e1 = stats.events.find((e) => e.id === 'e1')!

    expect(e1).toMatchObject({ paid: 3, manual: 1, issued: 4, checkedIn: 2, capacity: 110, remaining: 106 })
    expect(e1.checkInRate).toBeCloseTo(0.5)
    // Each payment counted once even when it covers several tickets.
    expect(e1.revenueCents).toBe(4599 + 5749)
    expect(e1.revenueEstimated).toBe(false)
    expect(e1.ticketTypes.find((t) => t.ticketId === 't-std')).toMatchObject({ paid: 2, manual: 1, revenueCents: 4599 })
    expect(e1.ticketTypes.find((t) => t.ticketId === 't-vip')).toMatchObject({ paid: 1, manual: 0, revenueCents: 5749 })
    expect(stats.totals).toMatchObject({ paid: 3, manual: 1, issued: 4, checkedIn: 2, revenueCents: 10348 })
  })

  it('falls back to catalogue prices when Stripe could not be read, and says so', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [
      reservation('e1', 't-std', 'pi_A'),
      reservation('e1', 't-std', 'pi_A'),
      reservation('e1', 't-std', 'Ajout manuel'),
    ]

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments: null, promoCodes: [] })

    expect(stats.stripeAvailable).toBe(false)
    expect(stats.events.find((e) => e.id === 'e1')).toMatchObject({ revenueCents: 4000, revenueEstimated: true })
  })

  it('estimates only the payments Stripe did not return', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [reservation('e1', 't-std', 'pi_A'), reservation('e1', 't-vip', 'pi_missing')]
    const payments = new Map([['pi_A', payment('pi_A', 2299)]])

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments, promoCodes: [] })

    expect(stats.events.find((e) => e.id === 'e1')).toMatchObject({ revenueCents: 2299 + 5000, revenueEstimated: true })
  })

  it('reports no attendance rate for an event where no ticket was scanned', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [reservation('e2', 't-e2', 'pi_C')]

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments: new Map(), promoCodes: [] })

    expect(stats.events.find((e) => e.id === 'e2')!.checkInRate).toBeNull()
    expect(stats.events.find((e) => e.id === 'e1')!.checkInRate).toBeNull()
  })

  it('computes the overall attendance only over events where tickets were scanned', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [
      reservation('e1', 't-std', 'pi_A', { available: false }),
      reservation('e1', 't-std', 'pi_B'),
      // e2 happened before the scanner existed: nothing scanned, it must not drag the rate down.
      reservation('e2', 't-e2', 'pi_C'),
      reservation('e2', 't-e2', 'pi_D'),
    ]

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments: new Map(), promoCodes: [] })

    expect(stats.totals.checkInRate).toBeCloseTo(0.5)
    expect(stats.totals.scannedEventsIssued).toBe(2)
  })

  it('keeps only the selected event when an event id is given', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [reservation('e1', 't-std', 'pi_A'), reservation('e2', 't-e2', 'pi_C')]
    const payments = new Map([
      ['pi_A', payment('pi_A', 2000)],
      ['pi_C', payment('pi_C', 3000, { promoCode: 'VIP10', discountCents: 300 })],
    ])

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments, promoCodes: [] }, 'e2')

    expect(stats.events.map((e) => e.id)).toEqual(['e2'])
    expect(stats.totals.revenueCents).toBe(3000)
    expect(stats.promos.map((p) => p.code)).toEqual(['VIP10'])
  })

  it('groups tickets and revenue by week starting on Monday, Montréal time', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [
      // Sunday 23:30 in Montréal = Monday 04:30 UTC: still the week of Monday Nov 2.
      reservation('e1', 't-std', 'pi_A', { $createdAt: '2026-11-09T04:30:00.000Z' }),
      reservation('e1', 't-std', 'pi_B', { $createdAt: '2026-11-10T15:00:00.000Z' }),
      reservation('e1', 't-std', 'pi_B', { $createdAt: '2026-11-10T15:00:00.000Z' }),
      reservation('e1', 't-std', 'Ajout manuel', { $createdAt: '2026-11-11T15:00:00.000Z' }),
    ]
    const payments = new Map([
      ['pi_A', payment('pi_A', 2000)],
      ['pi_B', payment('pi_B', 4000)],
    ])

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments, promoCodes: [] })

    expect(stats.weekly).toEqual([
      { weekStart: '2026-11-02', paid: 1, manual: 0, revenueCents: 2000 },
      { weekStart: '2026-11-09', paid: 2, manual: 1, revenueCents: 4000 },
    ])
  })

  it('reports promo code uses, with the stored discount or an estimate from the current code', () => {
    const { events, ticketsByEvent } = base()
    const reservations = [
      reservation('e1', 't-std', 'pi_A'),
      reservation('e1', 't-std', 'pi_A'),
      reservation('e1', 't-std', 'pi_B'),
      reservation('e1', 't-vip', 'pi_C'),
    ]
    const payments = new Map([
      ['pi_A', payment('pi_A', 3679, { promoCode: 'noel20', discountCents: 800 })],
      ['pi_B', payment('pi_B', 1840, { promoCode: 'NOEL20' })],
      ['pi_C', payment('pi_C', 5000, { promoCode: 'GONE' })],
    ])
    const promoCodes = [{ $id: 'p1', code: 'NOEL20', type: 'percentage', value: 20, active: true }] as PromoCode[]

    const stats = computeStatistics({ events, ticketsByEvent, reservations, payments, promoCodes })

    expect(stats.promos.find((p) => p.code === 'NOEL20')).toEqual({
      code: 'NOEL20',
      uses: 2,
      tickets: 3,
      revenueCents: 3679 + 1840,
      // 800 stored + 20% of 20 $ estimated for pi_B
      discountCents: 800 + 400,
      discountEstimated: true,
    })
    expect(stats.promos.find((p) => p.code === 'GONE')).toMatchObject({ uses: 1, discountCents: null, discountEstimated: true })
  })
})

describe('weekStart', () => {
  it('returns the Monday of the week in the given time zone', () => {
    expect(weekStart(new Date('2026-12-06T12:00:00Z'), 'America/Toronto')).toBe('2026-11-30') // Sunday
    expect(weekStart(new Date('2026-12-07T12:00:00Z'), 'America/Toronto')).toBe('2026-12-07') // Monday
  })
})
