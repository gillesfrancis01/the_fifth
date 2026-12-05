'use client'

import React, { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Provider, events as Event } from '@/types'
import {
  updateProviderApplicationStatus,
  deleteProviderApplication,
  bulkUpdateProviderApplicationStatus,
  bulkDeleteProviderApplications,
  type BulkActionResult,
} from '@/app/actions/adminProviders'
import { PiCheck, PiX, PiTrash, PiBriefcase, PiEnvelope, PiPhone, PiGlobe, PiCalendar } from 'react-icons/pi'

interface ProviderManagerProps {
  providers: Provider[]
  events: Event[]
}

export default function ProviderManager({ providers, events }: ProviderManagerProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'accepted' | 'rejected'>('all')
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const handleUpdateStatus = (id: string, newStatus: 'accepted' | 'rejected') => {
    startTransition(async () => {
      const result = await updateProviderApplicationStatus(id, newStatus)
      if (result.success) {
        setBanner({ 
          type: 'success', 
          message: `Statut de la candidature mis à jour avec succès (${newStatus === 'accepted' ? 'Acceptée' : 'Refusée'}).` 
        })
        router.refresh()
      } else {
        setBanner({ type: 'error', message: result.error || 'Erreur lors de la mise à jour.' })
      }
    })
  }

  const handleDelete = (id: string) => {
    if (!window.confirm('Voulez-vous vraiment supprimer cette candidature ?')) {
      return
    }

    startTransition(async () => {
      const result = await deleteProviderApplication(id)
      if (result.success) {
        setBanner({ type: 'success', message: 'Candidature supprimée avec succès.' })
        router.refresh()
      } else {
        setBanner({ type: 'error', message: result.error || 'Erreur lors de la suppression.' })
      }
    })
  }

  const filteredProviders = providers.filter(provider => {
    if (activeTab === 'all') return true
    return provider.status === activeTab
  })

  // Only the applications still visible in the current tab count as selected:
  // after a refresh, deleted or re-filtered applications drop out on their own.
  const selectedVisibleIds = useMemo(
    () => filteredProviders.filter((provider) => selectedIds.has(provider.$id)).map((provider) => provider.$id),
    [filteredProviders, selectedIds]
  )
  const selectedCount = selectedVisibleIds.length
  const allVisibleSelected = filteredProviders.length > 0 && selectedCount === filteredProviders.length

  const changeTab = (tab: typeof activeTab) => {
    setActiveTab(tab)
    setSelectedIds(new Set())
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleAllVisible = () => {
    setSelectedIds(allVisibleSelected ? new Set() : new Set(filteredProviders.map((provider) => provider.$id)))
  }

  const plural = (count: number) => (count > 1 ? 's' : '')

  const describeBulkResult = (result: BulkActionResult, verb: string) => {
    const parts = [`${result.processed} candidature${plural(result.processed)} ${verb}${plural(result.processed)}`]
    if (result.skipped > 0) parts.push(`${result.skipped} déjà dans ce statut`)
    if (result.failed > 0) parts.push(`${result.failed} en échec`)
    if (result.emailFailed > 0) {
      parts.push(`${result.emailFailed} courriel${plural(result.emailFailed)} non envoyé${plural(result.emailFailed)}`)
    }
    return parts.join(' · ') + '.'
  }

  const handleBulkStatus = (newStatus: 'accepted' | 'rejected') => {
    const ids = selectedVisibleIds
    if (ids.length === 0) return
    const label = newStatus === 'accepted' ? 'Accepter' : 'Refuser'
    if (
      !window.confirm(
        `${label} ${ids.length} candidature${plural(ids.length)} ? Un courriel sera envoyé à chaque prestataire dont le statut change.`
      )
    ) {
      return
    }

    startTransition(async () => {
      const result = await bulkUpdateProviderApplicationStatus(ids, newStatus)
      if (result.error && result.processed === 0 && result.failed === 0) {
        setBanner({ type: 'error', message: result.error })
        return
      }
      setBanner({
        type: result.success ? 'success' : 'error',
        message: describeBulkResult(result, newStatus === 'accepted' ? 'acceptée' : 'refusée'),
      })
      setSelectedIds(new Set())
      router.refresh()
    })
  }

  const handleBulkDelete = () => {
    const ids = selectedVisibleIds
    if (ids.length === 0) return
    if (!window.confirm(`Supprimer définitivement ${ids.length} candidature${plural(ids.length)} ?`)) {
      return
    }

    startTransition(async () => {
      const result = await bulkDeleteProviderApplications(ids)
      if (result.error && result.processed === 0 && result.failed === 0) {
        setBanner({ type: 'error', message: result.error })
        return
      }
      setBanner({
        type: result.success ? 'success' : 'error',
        message: describeBulkResult(result, 'supprimée'),
      })
      setSelectedIds(new Set())
      router.refresh()
    })
  }

  // Get event name helper
  const getEventName = (eventId?: string | null) => {
    if (!eventId) return 'Candidature spontanée'
    const event = events.find(e => e.$id === eventId)
    return event ? event.name : 'Événement inconnu'
  }

  return (
    <div className="space-y-6">
      {/* Tab Filters */}
      <div className="flex flex-wrap border-b border-white/10 pb-px">
        {(['all', 'pending', 'accepted', 'rejected'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => changeTab(tab)}
            className={`border-b-2 px-6 py-3 text-sm font-medium transition-all ${
              activeTab === tab
                ? 'border-main text-white'
                : 'border-transparent text-white/50 hover:text-white'
            }`}
          >
            {tab === 'all' && 'Toutes les candidatures'}
            {tab === 'pending' && 'En attente'}
            {tab === 'accepted' && 'Acceptées'}
            {tab === 'rejected' && 'Refusées'}
            <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-xs text-white/80">
              {tab === 'all' 
                ? providers.length 
                : providers.filter(p => p.status === tab).length
              }
            </span>
          </button>
        ))}
      </div>

      {banner && (
        <p
          className={`rounded-2xl border px-4 py-3 text-sm ${banner.type === 'success'
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            : 'border-red-500/40 bg-red-500/10 text-red-200'
            }`}
        >
          {banner.message}
        </p>
      )}

      {/* Select-all row */}
      {filteredProviders.length > 0 && (
        <div className="flex items-center rounded-2xl border border-white/10 bg-black/40 px-4 py-3">
          <label className="flex cursor-pointer items-center gap-3 text-sm text-white/80">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              ref={(input) => {
                if (input) input.indeterminate = selectedCount > 0 && !allVisibleSelected
              }}
              onChange={toggleAllVisible}
              disabled={isPending}
              className="h-5 w-5 cursor-pointer accent-[#c9a14d]"
              aria-label="Tout sélectionner"
            />
            {selectedCount > 0
              ? `${selectedCount} sélectionnée${plural(selectedCount)} sur ${filteredProviders.length}`
              : `Tout sélectionner (${filteredProviders.length})`}
          </label>
        </div>
      )}

      {/* Floating bulk-action bar: fixed so it stays reachable while scrolling,
          above the mobile bottom navigation. */}
      {selectedCount > 0 && (
        <div
          role="toolbar"
          aria-label="Actions sur la sélection"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex flex-wrap items-center gap-2 rounded-2xl border border-[#c9a14d]/60 bg-[#0d0d0d] px-4 py-3 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.9)] xl:inset-x-auto xl:bottom-8 xl:right-12 xl:gap-3"
        >
          <span className="mr-auto text-sm font-medium text-white">
            {selectedCount} sélectionnée{plural(selectedCount)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            disabled={isPending}
            className="px-2 py-1 text-xs text-white/55 underline-offset-4 transition hover:text-white hover:underline disabled:opacity-50 xl:order-last"
          >
            Désélectionner
          </button>
          <div className="grid w-full grid-cols-3 gap-2 xl:flex xl:w-auto">
            <button
              type="button"
              onClick={() => handleBulkStatus('accepted')}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-600/80 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-50"
            >
              <PiCheck className="h-4 w-4" />
              Accepter
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus('rejected')}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/85 transition hover:border-red-500/50 hover:bg-red-950/20 hover:text-red-200 disabled:opacity-50"
            >
              <PiX className="h-4 w-4" />
              Refuser
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-300 transition hover:border-red-500 hover:bg-red-950/40 hover:text-red-200 disabled:opacity-50"
            >
              <PiTrash className="h-4 w-4" />
              Supprimer
            </button>
          </div>
        </div>
      )}

      {/* Grid of applications */}
      <div className={`grid gap-6 md:grid-cols-2 ${selectedCount > 0 ? 'pb-32 xl:pb-20' : ''}`}>
        {filteredProviders.map((provider) => {
          const isSelected = selectedIds.has(provider.$id)
          return (
          <article
            key={provider.$id}
            className={`flex min-w-0 flex-col justify-between space-y-4 rounded-3xl border p-6 transition ${
              isSelected ? 'border-[#c9a14d]/70 bg-[#c9a14d]/5' : 'border-white/10 bg-black/35 hover:border-white/20'
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelected(provider.$id)}
                  disabled={isPending}
                  className="mt-1.5 h-5 w-5 flex-shrink-0 cursor-pointer accent-[#c9a14d]"
                  aria-label={`Sélectionner la candidature de ${provider.name}`}
                />
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading text-xl font-medium text-white">{provider.name}</h3>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-main font-semibold mt-1">
                    <PiBriefcase className="h-3.5 w-3.5" />
                    {provider.specialty}
                  </span>
                </div>
                
                {/* Status Badge */}
                <span
                  className={`inline-flex rounded-full border px-3 py-1 text-xs uppercase tracking-wider font-semibold ${
                    provider.status === 'accepted'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : provider.status === 'rejected'
                      ? 'border-red-500/40 bg-red-500/10 text-red-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {provider.status === 'accepted' && 'Accepté'}
                  {provider.status === 'rejected' && 'Refusé'}
                  {provider.status === 'pending' && 'En attente'}
                </span>
              </div>

              {/* Event target */}
              <p className="flex items-center gap-2 text-sm text-white/70">
                <PiCalendar className="h-4.5 w-4.5 text-main/80 flex-shrink-0" />
                <span className="font-medium">Événement :</span>
                <span className="text-white/90">{getEventName(provider.eventId)}</span>
              </p>

              {/* Contact info */}
              <div className="space-y-2 text-xs text-white/60 bg-black/40 rounded-xl p-3 border border-white/5">
                <p className="flex items-center gap-2">
                  <PiEnvelope className="h-4 w-4 text-main/70" />
                  <a href={`mailto:${provider.email}`} className="hover:underline hover:text-white">
                    {provider.email}
                  </a>
                </p>
                <p className="flex items-center gap-2">
                  <PiPhone className="h-4 w-4 text-main/70" />
                  <a href={`tel:${provider.phone}`} className="hover:underline hover:text-white">
                    {provider.phone}
                  </a>
                </p>
                <p className="flex items-center gap-2">
                  <PiGlobe className="h-4 w-4 text-main/70" />
                  <a
                    href={provider.portfolio}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-white truncate max-w-[280px]"
                  >
                    {provider.portfolio}
                  </a>
                </p>
              </div>

              {/* Presentation message */}
              {provider.message && (
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-white/45 font-semibold">Présentation :</p>
                  <p className="text-sm text-white/75 italic bg-white/5 rounded-xl p-3 border border-white/5 whitespace-pre-wrap">
                    “{provider.message}”
                  </p>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 pt-4 border-t border-white/5">
              {provider.status !== 'accepted' && (
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(provider.$id, 'accepted')}
                  disabled={isPending}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-600/80 hover:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50"
                >
                  <PiCheck className="h-4 w-4" />
                  Accepter
                </button>
              )}
              {provider.status !== 'rejected' && (
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(provider.$id, 'rejected')}
                  disabled={isPending}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-white/10 hover:border-red-500/50 hover:bg-red-950/20 px-4 py-2 text-xs font-semibold text-white/80 hover:text-red-200 transition disabled:opacity-50"
                >
                  <PiX className="h-4 w-4" />
                  Refuser
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDelete(provider.$id)}
                disabled={isPending}
                className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-red-500/30 hover:border-red-500 hover:bg-red-950/40 text-red-400 hover:text-red-200 transition disabled:opacity-50"
                title="Supprimer la candidature"
              >
                <PiTrash className="h-4 w-4" />
              </button>
            </div>
          </article>
          )
        })}

        {filteredProviders.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-white/15 bg-black/35 p-12 text-center text-sm text-white/60">
            Aucune candidature trouvée pour cette catégorie.
          </div>
        )}
      </div>
    </div>
  )
}
