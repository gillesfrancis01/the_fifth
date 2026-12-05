'use client'

import React, { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { PiBellSimpleRinging } from 'react-icons/pi'
import { getAdminNotifications, markNotificationsSeen, type AdminNotifications } from '@/app/actions/adminNotifications'
import { useAnchoredPanel } from './useAnchoredPanel'

const REFRESH_MS = 2 * 60 * 1000

const timeAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (minutes < 60) return `il y a ${Math.max(minutes, 1)} min`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `il y a ${hours} h`
  return `il y a ${Math.round(hours / 24)} j`
}

export default function NotificationBell({ className }: { className: string }) {
  const [data, setData] = useState<AdminNotifications | null>(null)
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelStyle = useAnchoredPanel(buttonRef, open, 400)

  const refresh = useCallback(() => {
    getAdminNotifications()
      .then((result) => result && setData(result))
      .catch(() => {})
  }, [])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const markSeen = () =>
    startTransition(async () => {
      await markNotificationsSeen()
      refresh()
    })

  const count = data?.count ?? 0
  const nothing = data && data.reservations.total + data.messages.total + data.providers.total === 0

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setOpen((value) => !value)
          if (!open) refresh()
        }}
        className={className}
        aria-label={count > 0 ? `Notifications : ${count} à traiter` : 'Notifications'}
        aria-expanded={open}
      >
        <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(201,161,77,0.18),transparent_68%)] opacity-0 transition group-hover:opacity-100" />
        <PiBellSimpleRinging className="relative h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[#c9a14d] px-1.5 text-[10px] font-bold leading-5 text-black">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={panelStyle}
            role="dialog"
            aria-label="Notifications"
            className="max-h-[75vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0d0d0d] p-5 text-sm text-white/80 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="font-heading text-lg text-white">À traiter</p>
              {data && data.reservations.total + data.messages.total > 0 && (
                <button
                  type="button"
                  onClick={markSeen}
                  disabled={isPending}
                  className="text-[11px] uppercase tracking-[0.2em] text-white/50 transition hover:text-white disabled:opacity-50"
                >
                  Tout marquer comme vu
                </button>
              )}
            </div>

            {!data && <p className="text-white/55">Chargement…</p>}
            {nothing && <p className="text-white/55">Rien de nouveau. Tout est à jour.</p>}

            {data && data.reservations.total > 0 && (
              <Section title={`${data.reservations.total} nouvelle${data.reservations.total > 1 ? 's' : ''} réservation${data.reservations.total > 1 ? 's' : ''}`} href="/admin/reservations" onNavigate={() => setOpen(false)}>
                {data.reservations.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-white">{item.customer}</span>
                      <span className="block truncate text-xs text-white/50">
                        {item.event}
                        {item.ticket ? ` · ${item.ticket}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-white/40">{timeAgo(item.createdAt)}</span>
                  </li>
                ))}
              </Section>
            )}

            {data && data.providers.total > 0 && (
              <Section title={`${data.providers.total} candidature${data.providers.total > 1 ? 's' : ''} en attente`} href="/admin/providers" onNavigate={() => setOpen(false)}>
                {data.providers.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">
                      <span className="text-white">{item.name}</span>
                      {item.specialty && <span className="text-white/50"> · {item.specialty}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-white/40">{timeAgo(item.createdAt)}</span>
                  </li>
                ))}
              </Section>
            )}

            {data && data.messages.total > 0 && (
              <Section title={`${data.messages.total} nouveau${data.messages.total > 1 ? 'x' : ''} message${data.messages.total > 1 ? 's' : ''} de contact`}>
                {data.messages.items.map((item) => (
                  <li key={item.id} className="space-y-1">
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0 truncate text-white">
                        {item.name}
                        {item.subject && <span className="text-white/50"> · {item.subject}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-white/40">{timeAgo(item.createdAt)}</span>
                    </div>
                    {item.preview && <p className="line-clamp-2 text-xs text-white/55">{item.preview}</p>}
                    {item.email && (
                      <a href={`mailto:${item.email}`} className="text-xs text-[#c9a14d] hover:underline">
                        Répondre à {item.email}
                      </a>
                    )}
                  </li>
                ))}
              </Section>
            )}

            {data && (
              <p className="mt-4 border-t border-white/10 pt-3 text-[11px] text-white/40">
                Réservations et messages reçus depuis le{' '}
                {new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Toronto' }).format(new Date(data.since))}.
              </p>
            )}
          </div>,
          document.body
        )}
    </>
  )
}

function Section({
  title,
  href,
  onNavigate,
  children,
}: {
  title: string
  href?: string
  onNavigate?: () => void
  children: React.ReactNode
}) {
  return (
    <section className="mb-4 space-y-2 rounded-2xl border border-white/10 bg-black/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs uppercase tracking-[0.2em] text-white/60">{title}</p>
        {href && (
          <Link href={href} onClick={onNavigate} className="text-[11px] uppercase tracking-[0.2em] text-[#c9a14d] hover:underline">
            Voir
          </Link>
        )}
      </div>
      <ul className="space-y-3">{children}</ul>
    </section>
  )
}
