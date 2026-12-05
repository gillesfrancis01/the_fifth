'use client'

import React, { useState, useTransition } from 'react'
import { saveSiteSettings } from '@/app/actions/siteSettings'
import type { SiteSettings } from '@/utils/siteSettingsShared'

const inputClass =
  'w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition focus:border-[rgba(201,161,77,0.55)]'

export default function SettingsForm({ initial, senderEmail }: { initial: SiteSettings; senderEmail: string }) {
  const [values, setValues] = useState<SiteSettings>(initial)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const set = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => setValues((current) => ({ ...current, [key]: value }))
  const text = (key: keyof SiteSettings) => ({
    value: String(values[key] ?? ''),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(key, event.target.value as never),
  })

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    startTransition(async () => {
      const result = await saveSiteSettings(values)
      setBanner(
        result.success
          ? { type: 'success', message: 'Réglages enregistrés. Le site public est mis à jour.' }
          : { type: 'error', message: result.error || 'Impossible d’enregistrer.' }
      )
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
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

      <Card title="Alertes" text="Où arrivent les messages du formulaire de contact et les candidatures de prestataires.">
        <Field label="Courriel des alertes" hint={`Laissez vide pour utiliser ${senderEmail}.`}>
          <input type="email" className={inputClass} placeholder={senderEmail} {...text('alertEmail')} />
        </Field>
      </Card>

      <Card title="Fenêtre infolettre" text="La fenêtre qui propose l’inscription à l’infolettre lors d’une première visite du site.">
        <label className="flex items-center gap-3 text-sm text-white/85">
          <input
            type="checkbox"
            checked={values.newsletterEnabled}
            onChange={(event) => set('newsletterEnabled', event.target.checked)}
            className="h-5 w-5 accent-[#c9a14d]"
          />
          Afficher la fenêtre infolettre
        </label>
        <Field label="Délai d’apparition (secondes)" hint="Entre 0 et 600. Elle ne s’affiche qu’une fois par visiteur.">
          <input
            type="number"
            min={0}
            max={600}
            disabled={!values.newsletterEnabled}
            className={`${inputClass} max-w-[160px] disabled:opacity-50`}
            value={values.newsletterDelaySeconds}
            onChange={(event) => set('newsletterDelaySeconds', Number(event.target.value))}
          />
        </Field>
      </Card>

      <Card title="Coordonnées du site" text="Affichées dans le pied de page, la section contact de l’accueil, les pages Services et la page Contact.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Courriel">
            <input type="email" required className={inputClass} {...text('contactEmail')} />
          </Field>
          <Field label="Téléphone">
            <input type="tel" required className={inputClass} {...text('contactPhone')} />
          </Field>
        </div>
        <Field label="Adresse">
          <input required className={inputClass} {...text('contactAddress')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Facebook">
            <input type="url" className={inputClass} placeholder="https://…" {...text('facebookUrl')} />
          </Field>
          <Field label="Instagram">
            <input type="url" className={inputClass} placeholder="https://…" {...text('instagramUrl')} />
          </Field>
          <Field label="YouTube">
            <input type="url" className={inputClass} placeholder="https://…" {...text('youtubeUrl')} />
          </Field>
          <Field label="TikTok">
            <input type="url" className={inputClass} placeholder="https://…" {...text('tiktokUrl')} />
          </Field>
        </div>
        <p className="text-xs text-white/45">Un réseau laissé vide n’apparaît pas sur le site.</p>
      </Card>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-[#c9a14d] px-8 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-black transition hover:bg-[#d8b468] disabled:opacity-50"
        >
          {isPending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  )
}

function Card({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="space-y-5 rounded-3xl border border-white/10 bg-black/40 p-6">
      <header className="space-y-1">
        <h2 className="font-heading text-2xl text-white">{title}</h2>
        <p className="text-sm text-white/60">{text}</p>
      </header>
      {children}
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm text-white/80">
      <span className="text-[11px] uppercase tracking-[0.35em] text-white/50">{label}</span>
      {children}
      {hint && <span className="text-xs text-white/45">{hint}</span>}
    </label>
  )
}
