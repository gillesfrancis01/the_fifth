import type { events as Event, PromoCode, Reservation, TicketWithAvailability } from '@/types'

export const STATS_TIME_ZONE = 'America/Toronto' // Montréal

/** What the statistics need from a succeeded Stripe PaymentIntent. */
export interface PaymentInfo {
  id: string
  /** Amount collected, in cents, taxes included. */
  amount: number
  /** Unix timestamp (seconds). */
  created: number
  promoCode?: string | null
  /** Discount stored in the payment metadata (payments made after 2026-12-05). */
  discountCents?: number | null
}

export interface StatsInput {
  events: Event[]
  ticketsByEvent: Map<string, TicketWithAvailability[]>
  reservations: Reservation[]
  /** null when Stripe could not be read: revenue then falls back to catalogue prices. */
  payments: Map<string, PaymentInfo> | null
  promoCodes: PromoCode[]
  timeZone?: string
}

export interface TicketTypeStats {
  ticketId: string
  name: string
  price: number
  quantity: number
  paid: number
  manual: number
  revenueCents: number
}

export interface EventStats {
  id: string
  name: string
  date?: string
  capacity: number
  paid: number
  manual: number
  issued: number
  remaining: number
  checkedIn: number
  /** checkedIn / issued, or null when no ticket was scanned at the door (no scanning used for this event). */
  checkInRate: number | null
  revenueCents: number
  /** True when part of the revenue comes from catalogue prices instead of Stripe. */
  revenueEstimated: boolean
  ticketTypes: TicketTypeStats[]
}

export interface WeeklySales {
  /** Monday of the week, YYYY-MM-DD, Montréal time. */
  weekStart: string
  paid: number
  manual: number
  revenueCents: number
}

export interface PromoStats {
  code: string
  uses: number
  tickets: number
  revenueCents: number
  /** null when it cannot be known (old payment and the code no longer exists). */
  discountCents: number | null
  discountEstimated: boolean
}

export interface Statistics {
  stripeAvailable: boolean
  totals: {
    capacity: number
    paid: number
    manual: number
    issued: number
    remaining: number
    checkedIn: number
    /** Over the events where tickets were scanned at the door only. */
    checkInRate: number | null
    /** Tickets issued for the events where tickets were scanned (denominator of checkInRate). */
    scannedEventsIssued: number
    revenueCents: number
    revenueEstimated: boolean
  }
  events: EventStats[]
  weekly: WeeklySales[]
  promos: PromoStats[]
}

export const isOnlineSale = (reservation: Reservation) => /^pi_/.test(reservation.paymentIntent ?? '')

/** YYYY-MM-DD of a date in a time zone. */
export function localDay(date: Date, timeZone = STATS_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/** Monday (YYYY-MM-DD) of the week containing `date`, in a time zone. */
export function weekStart(date: Date, timeZone = STATS_TIME_ZONE): string {
  const [year, month, day] = localDay(date, timeZone).split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day))
  const mondayOffset = (utc.getUTCDay() + 6) % 7
  utc.setUTCDate(utc.getUTCDate() - mondayOffset)
  return utc.toISOString().slice(0, 10)
}

function estimateDiscountCents(promo: PromoCode | undefined, catalogueCents: number): number | null {
  if (!promo) return null
  if (promo.type === 'percentage') return Math.round(catalogueCents * (Math.min(promo.value, 100) / 100))
  if (promo.type === 'fixed') return Math.min(Math.round(promo.value * 100), catalogueCents)
  return null
}

export function computeStatistics(input: StatsInput, eventId?: string): Statistics {
  const { ticketsByEvent, payments, promoCodes } = input
  const timeZone = input.timeZone ?? STATS_TIME_ZONE

  const events = eventId ? input.events.filter((event) => event.$id === eventId) : input.events
  const eventIds = new Set(events.map((event) => event.$id))
  const reservations = input.reservations.filter((reservation) => eventIds.has(reservation.event_ID))

  const ticketById = new Map<string, TicketWithAvailability>()
  ticketsByEvent.forEach((tickets) => tickets.forEach((ticket) => ticketById.set(ticket.$id, ticket)))
  const priceCents = (ticketId: string) => Math.round((ticketById.get(ticketId)?.price ?? 0) * 100)

  // Reservations of each online payment (one payment can cover several tickets of the same type).
  const reservationsByPayment = new Map<string, Reservation[]>()
  reservations.filter(isOnlineSale).forEach((reservation) => {
    const list = reservationsByPayment.get(reservation.paymentIntent) ?? []
    list.push(reservation)
    reservationsByPayment.set(reservation.paymentIntent, list)
  })

  // Revenue of each payment: the Stripe amount, or the catalogue price when Stripe did not return it.
  const paymentRevenue = new Map<string, { cents: number; estimated: boolean }>()
  reservationsByPayment.forEach((list, paymentId) => {
    const stripePayment = payments?.get(paymentId)
    paymentRevenue.set(
      paymentId,
      stripePayment
        ? { cents: stripePayment.amount, estimated: false }
        : { cents: list.reduce((sum, reservation) => sum + priceCents(reservation.ticket_ID), 0), estimated: true }
    )
  })

  const eventStats: EventStats[] = events.map((event) => {
    const tickets = ticketsByEvent.get(event.$id) ?? []
    const eventReservations = reservations.filter((reservation) => reservation.event_ID === event.$id)

    const ticketTypes: TicketTypeStats[] = tickets.map((ticket) => ({
      ticketId: ticket.$id,
      name: ticket.name,
      price: ticket.price,
      quantity: Number(ticket.quantity ?? 0),
      paid: 0,
      manual: 0,
      revenueCents: 0,
    }))
    const typeById = new Map(ticketTypes.map((type) => [type.ticketId, type]))

    let paid = 0
    let manual = 0
    let checkedIn = 0
    let revenueCents = 0
    let revenueEstimated = false
    const countedPayments = new Set<string>()

    eventReservations.forEach((reservation) => {
      const online = isOnlineSale(reservation)
      if (online) paid++
      else manual++
      if (reservation.available === false) checkedIn++

      const type = typeById.get(reservation.ticket_ID)
      if (type) {
        if (online) type.paid++
        else type.manual++
      }

      if (online && !countedPayments.has(reservation.paymentIntent)) {
        countedPayments.add(reservation.paymentIntent)
        const revenue = paymentRevenue.get(reservation.paymentIntent)!
        revenueCents += revenue.cents
        revenueEstimated ||= revenue.estimated
        if (type) type.revenueCents += revenue.cents
      }
    })

    const capacity = ticketTypes.reduce((sum, type) => sum + type.quantity, 0)
    const issued = paid + manual

    return {
      id: event.$id,
      name: event.name,
      date: event.date,
      capacity,
      paid,
      manual,
      issued,
      remaining: Math.max(capacity - issued, 0),
      checkedIn,
      checkInRate: checkedIn > 0 ? checkedIn / issued : null,
      revenueCents,
      revenueEstimated,
      ticketTypes,
    }
  })

  // Weekly sales, by the date each ticket was issued.
  const weeks = new Map<string, WeeklySales>()
  const countedWeeklyPayments = new Set<string>()
  reservations.forEach((reservation) => {
    if (!reservation.$createdAt) return
    const key = weekStart(new Date(reservation.$createdAt), timeZone)
    const week = weeks.get(key) ?? { weekStart: key, paid: 0, manual: 0, revenueCents: 0 }
    if (isOnlineSale(reservation)) {
      week.paid++
      if (!countedWeeklyPayments.has(reservation.paymentIntent)) {
        countedWeeklyPayments.add(reservation.paymentIntent)
        week.revenueCents += paymentRevenue.get(reservation.paymentIntent)!.cents
      }
    } else {
      week.manual++
    }
    weeks.set(key, week)
  })

  // Promo codes, from the payments of the selected events.
  const promoByCode = new Map(promoCodes.map((promo) => [promo.code.trim().toUpperCase(), promo]))
  const promos = new Map<string, PromoStats>()
  reservationsByPayment.forEach((list, paymentId) => {
    const stripePayment = payments?.get(paymentId)
    const code = stripePayment?.promoCode?.trim().toUpperCase()
    if (!stripePayment || !code) return

    const promo = promos.get(code) ?? {
      code,
      uses: 0,
      tickets: 0,
      revenueCents: 0,
      discountCents: 0 as number | null,
      discountEstimated: false,
    }
    promo.uses++
    promo.tickets += list.length
    promo.revenueCents += stripePayment.amount

    let discount: number | null
    if (typeof stripePayment.discountCents === 'number') {
      discount = stripePayment.discountCents
    } else {
      const catalogueCents = list.reduce((sum, reservation) => sum + priceCents(reservation.ticket_ID), 0)
      discount = estimateDiscountCents(promoByCode.get(code), catalogueCents)
      promo.discountEstimated = true
    }
    promo.discountCents = promo.discountCents === null || discount === null ? null : promo.discountCents + discount
    promos.set(code, promo)
  })

  const sum = (key: 'capacity' | 'paid' | 'manual' | 'issued' | 'remaining' | 'checkedIn' | 'revenueCents') =>
    eventStats.reduce((total, event) => total + event[key], 0)
  const issued = sum('issued')
  const checkedIn = sum('checkedIn')
  const scannedEventsIssued = eventStats.filter((event) => event.checkedIn > 0).reduce((total, event) => total + event.issued, 0)

  return {
    stripeAvailable: payments !== null,
    totals: {
      capacity: sum('capacity'),
      paid: sum('paid'),
      manual: sum('manual'),
      issued,
      remaining: sum('remaining'),
      checkedIn,
      checkInRate: scannedEventsIssued > 0 ? checkedIn / scannedEventsIssued : null,
      scannedEventsIssued,
      revenueCents: sum('revenueCents'),
      revenueEstimated: eventStats.some((event) => event.revenueEstimated),
    },
    events: eventStats.sort((a, b) => Date.parse(b.date ?? '') - Date.parse(a.date ?? '')),
    weekly: [...weeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    promos: [...promos.values()].sort((a, b) => b.uses - a.uses),
  }
}
