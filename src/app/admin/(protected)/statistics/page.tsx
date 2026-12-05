import React from 'react'
import Link from 'next/link'
import { fetchEvents, fetchReservations, fetchTicketsForEvents } from '../loaders'
import { getPromoCodes } from '@/app/actions/promo'
import { computeStatistics, isOnlineSale, STATS_TIME_ZONE, type WeeklySales } from '@/utils/statistics'
import { loadStripePayments, loadVisitStats } from './data'
import StatisticsFilters from '@/components/admin/statistics/StatisticsFilters'
import BarChart from '@/components/admin/statistics/BarChart'
import type { PromoCode, Reservation } from '@/types'

export const dynamic = 'force-dynamic'

const money = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' })
const formatCents = (cents: number) => money.format(cents / 100)
const formatPercent = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)} %`)
const formatDate = (value?: string) =>
  value
    ? new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: STATS_TIME_ZONE }).format(
        new Date(value)
      )
    : '—'
const formatDay = (day: string, withYear = false) =>
  new Intl.DateTimeFormat('fr-CA', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`))

const formatMonth = (day: string) =>
  new Intl.DateTimeFormat('fr-CA', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))

const VISIT_PERIODS = [7, 30, 90]

const PAGE_NAMES: Record<string, string> = {
  '/': 'Accueil',
  '/about': 'À propos',
  '/service': 'Services',
  '/gallery': 'Galerie',
  '/portfolio': 'Portfolio',
  '/event': 'Événements',
  '/contact': 'Contact',
  '/devenir-prestataire': 'Devenir prestataire',
  '/privacy-policy': 'Politique de confidentialité',
  '/refund-policy': 'Politique de remboursement',
  '/success': 'Confirmation d’achat',
}

/** Every Monday from the first to the last week with sales, so empty weeks show as gaps. */
function fillWeeks(weeks: WeeklySales[]): WeeklySales[] {
  if (weeks.length === 0) return []
  const byStart = new Map(weeks.map((week) => [week.weekStart, week]))
  const filled: WeeklySales[] = []
  const cursor = new Date(`${weeks[0].weekStart}T12:00:00Z`)
  const last = weeks[weeks.length - 1].weekStart
  for (let i = 0; i < 260; i++) {
    const key = cursor.toISOString().slice(0, 10)
    filled.push(byStart.get(key) ?? { weekStart: key, paid: 0, manual: 0, revenueCents: 0 })
    if (key >= last) break
    cursor.setUTCDate(cursor.getUTCDate() + 7)
  }
  return filled
}

/** When the first reservation was made: Stripe payments are listed from that date. */
function oldestReservationDate(reservations: Reservation[]): Date {
  const timestamps = reservations.map((reservation) => Date.parse(reservation.$createdAt ?? '')).filter(Number.isFinite)
  return new Date(timestamps.length ? Math.min(...timestamps) : Date.now())
}

export default async function AdminStatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ evenement?: string; jours?: string }>
}) {
  const params = await searchParams
  const days = VISIT_PERIODS.includes(Number(params.jours)) ? Number(params.jours) : 30

  const [events, reservations] = await Promise.all([fetchEvents(), fetchReservations()])
  const eventId = events.some((event) => event.$id === params.evenement) ? params.evenement! : null

  const paymentIds = [...new Set(reservations.filter(isOnlineSale).map((reservation) => reservation.paymentIntent))]
  const oldest = oldestReservationDate(reservations)

  const [{ ticketsByEvent }, payments, promoCodes, visits] = await Promise.all([
    fetchTicketsForEvents(events),
    loadStripePayments(paymentIds, oldest),
    getPromoCodes().catch(() => [] as PromoCode[]),
    loadVisitStats(days),
  ])

  const stats = computeStatistics(
    { events, ticketsByEvent, reservations, payments, promoCodes: (promoCodes ?? []) as PromoCode[] },
    eventId ?? undefined
  )
  const selectedEvent = eventId ? stats.events[0] : null
  const weeks = fillWeeks(stats.weekly)
  const eventNameById = new Map(events.map((event) => [event.$id, event.name]))
  const pageName = (path: string) => {
    const detail = /^\/event\/(.+)$/.exec(path)
    if (detail) return `Événement : ${eventNameById.get(detail[1]) ?? detail[1]}`
    const service = /^\/service\/(.+)$/.exec(path)
    if (service) return `Service ${service[1]}`
    return PAGE_NAMES[path] ?? path
  }

  const { totals } = stats
  const fillRate = totals.capacity > 0 ? totals.issued / totals.capacity : null

  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-8">
        <div className="absolute inset-0 w-[70vw] bg-[radial-gradient(circle_at_top,rgba(201,161,77,0.12),transparent_70%)]" />
        <div className="relative space-y-6">
          <div className="space-y-4">
            <span className="inline-flex w-fit items-center rounded-full border border-white/20 bg-black/50 px-4 py-1 text-[11px] uppercase tracking-[0.4em] text-white/70">
              Mesure & pilotage
            </span>
            <h1 className="font-heading text-4xl text-main">Statistiques</h1>
            <p className="max-w-2xl text-sm text-white/70">
              Ventes, présence à la porte, codes promo et visites du site.
              {selectedEvent ? ` Filtré sur « ${selectedEvent.name} ».` : ' Tous les événements.'}
            </p>
          </div>
          <StatisticsFilters
            events={events
              .slice()
              .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
              .map((event) => ({ id: event.$id, label: `${event.name} · ${formatDate(event.date)}` }))}
            eventId={eventId}
            days={days}
          />
        </div>
      </section>

      {!stats.stripeAvailable ? (
        <Notice>
          Stripe n’a pas pu être lu : les revenus affichés sont estimés au prix des billets (sans codes promo ni taxes), et les
          codes promo ne sont pas disponibles.
        </Notice>
      ) : totals.revenueEstimated ? (
        <Notice>
          Quelques paiements n’ont pas été retrouvés dans Stripe : leur montant est estimé au prix du billet (repéré par « ≈ »).
        </Notice>
      ) : null}

      {/* Headline numbers */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Billets émis"
          value={totals.issued.toLocaleString('fr-CA')}
          helper={`${totals.paid} vendus en ligne · ${totals.manual} ajoutés à la main`}
        />
        <Tile
          label="Revenus encaissés"
          value={`${totals.revenueEstimated ? '≈ ' : ''}${formatCents(totals.revenueCents)}`}
          helper="Montants Stripe, taxes incluses, après codes promo"
        />
        <Tile
          label="Présence à la porte"
          value={formatPercent(totals.checkInRate)}
          helper={
            totals.checkInRate === null
              ? 'Aucun billet scanné à la porte'
              : `${totals.checkedIn} billets scannés sur ${totals.scannedEventsIssued} (événements avec scan)`
          }
        />
        <Tile
          label="Remplissage"
          value={formatPercent(fillRate)}
          helper={`${totals.remaining} billets restants sur ${totals.capacity}`}
        />
      </section>

      {/* Per event, or per ticket type when an event is selected */}
      <Card
        eyebrow={selectedEvent ? 'Détail' : 'Bilan'}
        title={selectedEvent ? 'Par type de billet' : 'Par événement'}
        action={selectedEvent ? <Link href="/admin/statistics" className="text-[11px] uppercase tracking-[0.3em] text-white/55 hover:text-white">Tous les événements</Link> : null}
      >
        <div className="-mx-2 overflow-x-auto px-2">
          {selectedEvent ? (
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.2em] text-white/45">
                  <th className="py-2 font-normal">Billet</th>
                  <th className="py-2 text-right font-normal">Prix</th>
                  <th className="py-2 text-right font-normal">Vendus</th>
                  <th className="py-2 text-right font-normal">À la main</th>
                  <th className="py-2 text-right font-normal">Capacité</th>
                  <th className="py-2 text-right font-normal">Revenus</th>
                </tr>
              </thead>
              <tbody>
                {selectedEvent.ticketTypes.map((type) => (
                  <tr key={type.ticketId} className="border-t border-white/5 text-white/80">
                    <td className="py-3 text-white">{type.name}</td>
                    <td className="py-3 text-right tabular-nums">{money.format(type.price)}</td>
                    <td className="py-3 text-right tabular-nums">{type.paid}</td>
                    <td className="py-3 text-right tabular-nums">{type.manual}</td>
                    <td className="py-3 text-right tabular-nums">{type.quantity}</td>
                    <td className="py-3 text-right tabular-nums">{formatCents(type.revenueCents)}</td>
                  </tr>
                ))}
                {selectedEvent.ticketTypes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-white/55">Aucun billet pour cet événement.</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.2em] text-white/45">
                  <th className="py-2 font-normal">Événement</th>
                  <th className="py-2 font-normal">Date</th>
                  <th className="py-2 text-right font-normal">Vendus</th>
                  <th className="py-2 text-right font-normal">À la main</th>
                  <th className="py-2 text-right font-normal">Restants</th>
                  <th className="py-2 text-right font-normal">Présence</th>
                  <th className="py-2 text-right font-normal">Revenus</th>
                </tr>
              </thead>
              <tbody>
                {stats.events.map((event) => (
                  <tr key={event.id} className="border-t border-white/5 text-white/80">
                    <td className="py-3">
                      <Link href={`/admin/statistics?evenement=${event.id}`} className="text-white underline-offset-4 hover:underline">
                        {event.name}
                      </Link>
                    </td>
                    <td className="py-3 text-white/60">{formatDate(event.date)}</td>
                    <td className="py-3 text-right tabular-nums">{event.paid}</td>
                    <td className="py-3 text-right tabular-nums">{event.manual}</td>
                    <td className="py-3 text-right tabular-nums">{event.remaining}</td>
                    <td className="py-3 text-right tabular-nums">
                      {formatPercent(event.checkInRate)}
                      {event.checkInRate !== null && <span className="ml-1 text-white/40">({event.checkedIn})</span>}
                    </td>
                    <td className="py-3 text-right tabular-nums">
                      {event.revenueEstimated ? '≈ ' : ''}
                      {formatCents(event.revenueCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Sales over time */}
      <section className="grid gap-8 xl:grid-cols-2">
        <Card eyebrow="Ventes dans le temps" title="Billets émis par semaine">
          <BarChart
            measure="Billets"
            data={weeks.map((week, index) => ({
              label: `Semaine du ${formatDay(week.weekStart, true)}`,
              tick: index === 0 || index === weeks.length - 1 ? formatMonth(week.weekStart) : '',
              value: week.paid + week.manual,
            }))}
            emptyText="Aucun billet émis pour l’instant."
          />
        </Card>
        <Card eyebrow="Ventes dans le temps" title="Revenus encaissés par semaine">
          <BarChart
            measure="Revenus"
            format="money"
            data={weeks.map((week, index) => ({
              label: `Semaine du ${formatDay(week.weekStart, true)}`,
              tick: index === 0 || index === weeks.length - 1 ? formatMonth(week.weekStart) : '',
              value: week.revenueCents,
            }))}
            emptyText="Aucun revenu pour l’instant."
          />
        </Card>
      </section>

      {/* Promo codes */}
      <Card eyebrow="Promotions" title="Codes promo">
        {!stats.stripeAvailable ? (
          <p className="text-sm text-white/60">Disponible quand Stripe peut être lu.</p>
        ) : stats.promos.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 bg-black/30 p-6 text-sm text-white/60">
            Aucun code promo utilisé{selectedEvent ? ' pour cet événement' : ''}.
          </p>
        ) : (
          <div className="-mx-2 overflow-x-auto px-2">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.2em] text-white/45">
                  <th className="py-2 font-normal">Code</th>
                  <th className="py-2 text-right font-normal">Utilisations</th>
                  <th className="py-2 text-right font-normal">Billets</th>
                  <th className="py-2 text-right font-normal">Encaissé</th>
                  <th className="py-2 text-right font-normal">Rabais accordé</th>
                </tr>
              </thead>
              <tbody>
                {stats.promos.map((promo) => (
                  <tr key={promo.code} className="border-t border-white/5 text-white/80">
                    <td className="py-3 font-mono text-white">{promo.code}</td>
                    <td className="py-3 text-right tabular-nums">{promo.uses}</td>
                    <td className="py-3 text-right tabular-nums">{promo.tickets}</td>
                    <td className="py-3 text-right tabular-nums">{formatCents(promo.revenueCents)}</td>
                    <td className="py-3 text-right tabular-nums">
                      {promo.discountCents === null
                        ? 'Inconnu'
                        : `${promo.discountEstimated ? '≈ ' : ''}${formatCents(promo.discountCents)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-white/45">
              Rabais avant taxes. « ≈ » : paiement antérieur au 5 décembre 2026, rabais recalculé avec la valeur actuelle du code.
            </p>
          </div>
        )}
      </Card>

      {/* Site visits */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.45em] text-white/55">Fréquentation</p>
            <h2 className="mt-1 font-heading text-2xl text-white">Visites du site · {days} derniers jours</h2>
          </div>
          <p className="text-xs text-white/45">Sans cookie · le personnel connecté et les robots ne sont pas comptés</p>
        </div>

        {visits === null ? (
          <Notice>Le compteur de visites n’est pas encore prêt (collections Appwrite manquantes).</Notice>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Tile label="Visites" value={visits.totalVisitors.toLocaleString('fr-CA')} helper="1 visiteur compté une fois par jour" />
              <Tile label="Pages vues" value={visits.totalViews.toLocaleString('fr-CA')} helper={`${(visits.totalViews / days).toFixed(1).replace('.', ',')} par jour en moyenne`} />
              <Tile
                label="Comptage depuis"
                value={visits.since ? formatDay(visits.since, true) : '—'}
                helper={visits.since ? 'Premier jour avec des visites' : 'Les visites apparaîtront dès la mise en ligne'}
              />
            </div>
            <div className="grid gap-8 xl:grid-cols-[1.6fr_1fr]">
              <Card eyebrow="Par jour" title="Visiteurs">
                <BarChart
                  measure="Visiteurs"
                  data={visits.days.map((day, index) => ({
                    label: formatDay(day.day, true),
                    tick: index === 0 || index === visits.days.length - 1 || (days <= 7) ? formatDay(day.day) : '',
                    value: day.visitors,
                  }))}
                  emptyText="Aucune visite comptée sur cette période."
                />
              </Card>
              <Card eyebrow="Par page" title="Pages les plus vues">
                {visits.pages.length === 0 ? (
                  <p className="text-sm text-white/60">Aucune page vue sur cette période.</p>
                ) : (
                  <ul className="space-y-3">
                    {visits.pages.slice(0, 10).map((page) => (
                      <li key={page.path} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate text-white/80" title={page.path}>{pageName(page.path)}</span>
                          <span className="tabular-nums text-white">{page.views.toLocaleString('fr-CA')}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#c9a14d]"
                            style={{ width: `${(page.views / visits.pages[0].views) * 100}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">{children}</p>
  )
}

function Tile({ label, value, helper }: { label: string; value: string; helper?: string }) {
  return (
    <div className="min-w-0 rounded-3xl border border-white/10 bg-black/35 p-5">
      <p className="text-[10px] uppercase tracking-[0.3em] text-white/50">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{value}</p>
      {helper && <p className="mt-1 text-xs text-white/45">{helper}</p>}
    </div>
  )
}

function Card({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow: string
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <article className="min-w-0 space-y-5 rounded-3xl border border-white/10 bg-[linear-gradient(170deg,rgba(10,10,10,0.9),rgba(4,4,4,0.78))] p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.45em] text-white/55">{eyebrow}</p>
          <h3 className="mt-1 font-heading text-2xl text-white">{title}</h3>
        </div>
        {action}
      </header>
      {children}
    </article>
  )
}
