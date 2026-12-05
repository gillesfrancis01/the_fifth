'use client'

import React, { useState } from 'react'

export interface BarDatum {
  /** Full label shown in the tooltip and the table (e.g. "Semaine du 2 nov."). */
  label: string
  /** Short label under the axis; leave empty to skip it. */
  tick?: string
  value: number
}

interface BarChartProps {
  data: BarDatum[]
  /** Name of the measure, used in the tooltip and the table header (e.g. "Billets"). */
  measure: string
  /** "money": values are cents, shown in CAD. */
  format?: 'number' | 'money'
  emptyText?: string
}

const money = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' })

const GOLD = '#c9a14d'
const GOLD_HOVER = '#e0bd70'

/** Single-series vertical bar chart: hover / focus tooltip on each bar, and a table view. */
export default function BarChart({ data, measure, format = 'number', emptyText }: BarChartProps) {
  const formatValue = (value: number) => (format === 'money' ? money.format(value / 100) : value.toLocaleString('fr-CA'))
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(0, ...data.map((d) => d.value))

  if (data.length === 0 || max === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-white/10 bg-black/30 p-6 text-sm text-white/60">
        {emptyText ?? 'Pas encore de données pour cette période.'}
      </p>
    )
  }

  const activeDatum = active !== null ? data[active] : null

  return (
    <div className="space-y-3">
      <div className="relative">
        {/* Recessive scale: the maximum only. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 text-[10px] text-white/40">
          <span>{formatValue(max)}</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        <div
          className="flex h-44 items-end gap-[2px] border-b border-white/20 pt-5"
          role="list"
          aria-label={`${measure} : graphique à barres`}
          onMouseLeave={() => setActive(null)}
        >
          {data.map((datum, index) => {
            const height = max > 0 ? (datum.value / max) * 100 : 0
            const isActive = active === index
            return (
              <div
                key={`${datum.label}-${index}`}
                role="listitem"
                tabIndex={0}
                aria-label={`${datum.label} : ${formatValue(datum.value)}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="group flex h-full min-w-0 flex-1 cursor-default items-end outline-none"
              >
                <div
                  className="w-full rounded-t-[4px] transition-colors group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-white"
                  style={{
                    height: `${Math.max(height, datum.value > 0 ? 1.5 : 0)}%`,
                    background: isActive ? GOLD_HOVER : GOLD,
                  }}
                />
              </div>
            )
          })}
        </div>

        {activeDatum && (
          <div
            className="pointer-events-none absolute top-5 z-10 rounded-xl border border-white/15 bg-[#111] px-3 py-2 text-xs shadow-xl"
            style={{
              left: `${((active! + 0.5) / data.length) * 100}%`,
              // Keep the tooltip inside the chart near its edges.
              transform: `translateX(${active! < data.length * 0.2 ? '0' : active! > data.length * 0.8 ? '-100%' : '-50%'})`,
            }}
          >
            <p className="text-sm font-semibold text-white">{formatValue(activeDatum.value)}</p>
            <p className="whitespace-nowrap text-white/55">
              {measure} · {activeDatum.label}
            </p>
          </div>
        )}
      </div>

      <div className="flex gap-[2px] text-[10px] text-white/45">
        {data.map((datum, index) => (
          <span
            key={`${datum.label}-tick-${index}`}
            className={`flex min-w-0 flex-1 overflow-visible whitespace-nowrap ${
              index === 0 ? 'justify-start' : index === data.length - 1 ? 'justify-end' : 'justify-center'
            }`}
          >
            {datum.tick ?? ''}
          </span>
        ))}
      </div>

      <details className="text-xs text-white/60">
        <summary className="cursor-pointer select-none text-white/50 hover:text-white">Voir le tableau</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-white/45">
              <th className="py-1 font-normal">Période</th>
              <th className="py-1 text-right font-normal">{measure}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((datum, index) => (
              <tr key={`${datum.label}-row-${index}`} className="border-t border-white/5">
                <td className="py-1">{datum.label}</td>
                <td className="py-1 text-right tabular-nums text-white/80">{formatValue(datum.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
