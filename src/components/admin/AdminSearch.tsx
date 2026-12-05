'use client'

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { FiSearch } from 'react-icons/fi'
import { searchAdmin, type AdminSearchResults } from '@/app/actions/adminSearch'
import { useAnchoredPanel } from './useAnchoredPanel'

type Result = { key: string; label: string; detail: string; href: string }

const formatDate = (value: string) =>
  value ? new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'America/Toronto' }).format(new Date(value)) : ''

function toGroups(results: AdminSearchResults): { title: string; items: Result[] }[] {
  return [
    {
      title: 'Événements',
      items: results.events.map((e) => ({ key: `e-${e.id}`, label: e.name, detail: formatDate(e.date), href: `/admin/statistics?evenement=${e.id}` })),
    },
    {
      title: 'Clients',
      items: results.customers.map((c) => ({ key: `c-${c.id}`, label: c.name, detail: c.email, href: `/admin/customers?q=${encodeURIComponent(c.email || c.name)}` })),
    },
    {
      title: 'Billets',
      items: results.tickets.map((t) => ({ key: `t-${t.id}`, label: t.name, detail: t.event, href: '/admin/tickets' })),
    },
  ].filter((group) => group.items.length > 0)
}

/** Search box of the admin header: events, customers and ticket types. */
export default function AdminSearch({ className }: { className?: string }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<AdminSearchResults | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelStyle = useAnchoredPanel(wrapperRef, open && query.trim().length >= 2, 420)

  // Search as the admin types (debounced).
  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) return
    let cancelled = false
    const timer = setTimeout(() => {
      setLoading(true)
      searchAdmin(trimmed)
        .then((found) => {
          if (!cancelled) {
            setResults(found)
            setActive(0)
          }
        })
        .catch(() => !cancelled && setResults(null))
        .finally(() => !cancelled && setLoading(false))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !wrapperRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  const groups = results ? toGroups(results) : []
  const flat = groups.flatMap((group) => group.items)

  const go = (result: Result) => {
    setOpen(false)
    setQuery('')
    setResults(null)
    router.push(result.href)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') setOpen(false)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, flat.length - 1))
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    }
    if (event.key === 'Enter' && flat[active]) {
      event.preventDefault()
      go(flat[active])
    }
  }

  const showPanel = open && query.trim().length >= 2

  return (
    <div ref={wrapperRef} className={`relative ${className ?? ''}`}>
      <FiSearch className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
      <input
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Rechercher un client, un billet, un événement…"
        aria-label="Rechercher dans l’admin"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="admin-search-results"
        aria-expanded={showPanel}
        className="w-full rounded-full border border-white/10 bg-white/5 px-12 py-3 text-sm text-white placeholder:text-white/40 focus:border-[rgba(201,161,77,0.55)] focus:outline-none focus:ring-2 focus:ring-[rgba(201,161,77,0.35)]"
      />

      {showPanel &&
        createPortal(
          <div
            ref={panelRef}
            style={panelStyle}
            id="admin-search-results"
            role="listbox"
            className="max-h-[70vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0d0d0d] p-3 text-sm shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
          >
            {loading && !results && <p className="px-3 py-2 text-white/55">Recherche…</p>}
            {results === null && !loading && <p className="px-3 py-2 text-white/55">La recherche est indisponible pour le moment.</p>}
            {results && flat.length === 0 && !loading && <p className="px-3 py-2 text-white/55">Aucun résultat pour « {query.trim()} ».</p>}
            {groups.map((group) => (
              <div key={group.title} className="py-1">
                <p className="px-3 pb-1 pt-2 text-[10px] uppercase tracking-[0.3em] text-white/40">{group.title}</p>
                {group.items.map((item) => {
                  const index = flat.indexOf(item)
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={index === active}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => go(item)}
                      className={`flex w-full items-baseline justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                        index === active ? 'bg-white/10' : ''
                      }`}
                    >
                      <span className="min-w-0 truncate text-white">{item.label}</span>
                      <span className="shrink-0 truncate text-xs text-white/45">{item.detail}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  )
}
