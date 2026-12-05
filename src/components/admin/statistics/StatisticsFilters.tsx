'use client'

import React, { useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

interface StatisticsFiltersProps {
  events: { id: string; label: string }[]
  eventId: string | null
  days: number
}

const selectClass =
  'w-full min-w-0 max-w-full truncate rounded-full border border-white/15 bg-black/50 px-4 py-2 text-sm text-white outline-none transition focus:border-[rgba(201,161,77,0.6)]'

/** One row of filters above the statistics; every block below follows them. */
export default function StatisticsFilters({ events, eventId, days }: StatisticsFiltersProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  const update = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set(key, value)
    else params.delete(key)
    startTransition(() => router.push(`${pathname}${params.size ? `?${params}` : ''}`))
  }

  return (
    <div className={`flex flex-wrap items-end gap-4 transition-opacity ${isPending ? 'opacity-60' : ''}`}>
      <label className="flex w-full min-w-0 flex-col gap-1.5 text-[11px] uppercase tracking-[0.3em] text-white/50 sm:w-auto sm:max-w-md">
        Événement
        <select className={selectClass} value={eventId ?? ''} onChange={(e) => update('evenement', e.target.value || null)}>
          <option value="">Tous les événements</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-[11px] uppercase tracking-[0.3em] text-white/50">
        Visites du site
        <select className={selectClass} value={String(days)} onChange={(e) => update('jours', e.target.value)}>
          <option value="7">7 derniers jours</option>
          <option value="30">30 derniers jours</option>
          <option value="90">90 derniers jours</option>
        </select>
      </label>
      {isPending && <span className="pb-2 text-xs text-white/50">Mise à jour…</span>}
    </div>
  )
}
