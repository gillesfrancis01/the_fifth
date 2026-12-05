'use client'

import React, { useState, useTransition } from 'react'
import { changeAdminPassword } from '@/app/actions/adminProfile'

const inputClass =
  'w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition focus:border-[rgba(201,161,77,0.55)]'

export default function ChangePasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (next !== confirm) {
      setBanner({ type: 'error', message: 'Les deux nouveaux mots de passe ne sont pas identiques.' })
      return
    }
    startTransition(async () => {
      const result = await changeAdminPassword(current, next)
      if (result.success) {
        setCurrent('')
        setNext('')
        setConfirm('')
        setBanner({
          type: 'success',
          message: 'Mot de passe changé. Les autres appareils connectés à l’admin ont été déconnectés.',
        })
      } else {
        setBanner({ type: 'error', message: result.error || 'Impossible de changer le mot de passe.' })
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl space-y-5 rounded-3xl border border-white/10 bg-black/40 p-6">
      <header className="space-y-1">
        <h2 className="font-heading text-2xl text-white">Mot de passe de l’admin</h2>
        <p className="text-sm text-white/60">
          Au moins 10 caractères. Après le changement, tous les autres appareils devront se reconnecter avec le nouveau mot de passe.
        </p>
      </header>

      {banner && (
        <p
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm ${
            banner.type === 'success' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {banner.message}
        </p>
      )}

      {[
        ['Mot de passe actuel', current, setCurrent, 'current-password'],
        ['Nouveau mot de passe', next, setNext, 'new-password'],
        ['Confirmer le nouveau mot de passe', confirm, setConfirm, 'new-password'],
      ].map(([label, value, setter, autoComplete]) => (
        <label key={label as string} className="flex flex-col gap-2 text-sm text-white/80">
          <span className="text-[11px] uppercase tracking-[0.35em] text-white/50">{label as string}</span>
          <input
            type={show ? 'text' : 'password'}
            required
            autoComplete={autoComplete as string}
            minLength={label === 'Mot de passe actuel' ? 1 : 10}
            value={value as string}
            onChange={(event) => (setter as (v: string) => void)(event.target.value)}
            className={inputClass}
          />
        </label>
      ))}

      <label className="flex items-center gap-3 text-sm text-white/70">
        <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} className="h-4 w-4 accent-[#c9a14d]" />
        Afficher les mots de passe
      </label>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-[#c9a14d] px-8 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-black transition hover:bg-[#d8b468] disabled:opacity-50"
        >
          {isPending ? 'Changement…' : 'Changer le mot de passe'}
        </button>
      </div>
    </form>
  )
}
