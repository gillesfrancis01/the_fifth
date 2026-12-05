'use client'

import React, { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { PiPencilSimple, PiPlus, PiTrash, PiImage, PiX } from 'react-icons/pi'
import type { PortfolioItem } from '@/types'
import {
  createPortfolioItem,
  updatePortfolioItem,
  deletePortfolioItem,
  type PortfolioInput,
} from '@/app/actions/portfolio'
import { uploadGalleryImage } from '@/app/actions/adminGallery'
import { appwriteImageUrl } from '@/utils/appwriteImage'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

const emptyForm: PortfolioInput = {
  name_fr: '',
  name_en: '',
  client: '',
  description_fr: '',
  description_en: '',
  image: '',
}

type Banner = { type: 'success' | 'error'; message: string } | null

export default function PortfolioManager({ items }: { items: PortfolioItem[] }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [banner, setBanner] = useState<Banner>(null)
  // null = form closed, 'new' = creating, otherwise the $id being edited
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState<PortfolioInput>(emptyForm)
  const [uploading, setUploading] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const openForm = (item?: PortfolioItem) => {
    setBanner(null)
    setEditing(item ? item.$id : 'new')
    setForm(
      item
        ? {
            name_fr: item.name_fr,
            name_en: item.name_en,
            client: item.client ?? '',
            description_fr: item.description_fr,
            description_en: item.description_en,
            image: item.image,
          }
        : emptyForm
    )
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const closeForm = () => {
    setEditing(null)
    setForm(emptyForm)
  }

  const onChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const onImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_UPLOAD_BYTES) {
      setBanner({ type: 'error', message: "L'image dépasse 10 Mo. Choisissez une image plus légère." })
      return
    }

    setUploading(true)
    setBanner(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const result = await uploadGalleryImage(formData)
      if (result.success && result.url) {
        setForm((current) => ({ ...current, image: result.url! }))
      } else {
        setBanner({ type: 'error', message: result.error || "Impossible d'envoyer l'image." })
      }
    } catch {
      setBanner({ type: 'error', message: "Impossible d'envoyer l'image." })
    } finally {
      setUploading(false)
    }
  }

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return

    startTransition(async () => {
      const result =
        editing === 'new' ? await createPortfolioItem(form) : await updatePortfolioItem(editing, form)
      if (result.success) {
        setBanner({ type: 'success', message: editing === 'new' ? 'Projet ajouté au portfolio.' : 'Projet modifié.' })
        closeForm()
        router.refresh()
      } else {
        setBanner({ type: 'error', message: result.error || "Impossible d'enregistrer le projet." })
      }
    })
  }

  const onDelete = (item: PortfolioItem) => {
    if (!window.confirm(`Supprimer définitivement le projet « ${item.name_fr} » du portfolio ?`)) return

    startTransition(async () => {
      const result = await deletePortfolioItem(item.$id)
      if (result.success) {
        setBanner({ type: 'success', message: 'Projet supprimé.' })
        if (editing === item.$id) closeForm()
        router.refresh()
      } else {
        setBanner({ type: 'error', message: result.error || 'Impossible de supprimer le projet.' })
      }
    })
  }

  const busy = isPending || uploading

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-white/60">
          {items.length} projet{items.length > 1 ? 's' : ''} · le plus récent apparaît en premier sur le site
        </p>
        <button
          type="button"
          onClick={() => openForm()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-full bg-[#c9a14d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-black transition hover:bg-[#d8b468] disabled:opacity-50"
        >
          <PiPlus className="h-4 w-4" />
          Nouveau projet
        </button>
      </div>

      {banner && (
        <p
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {banner.message}
        </p>
      )}

      {editing && (
        <form
          ref={formRef}
          onSubmit={onSubmit}
          className="scroll-mt-6 space-y-5 rounded-3xl border border-[#c9a14d]/40 bg-black/50 p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-heading text-2xl text-white">
              {editing === 'new' ? 'Nouveau projet' : 'Modifier le projet'}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              disabled={isPending}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:text-white"
              aria-label="Fermer le formulaire"
            >
              <PiX className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-5 md:grid-cols-[220px_1fr]">
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-[0.35em] text-white/50">Image</span>
              <label className="relative flex aspect-[4/3] w-full cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-white/20 bg-black/40 text-center text-xs text-white/55 transition hover:border-[#c9a14d]/60">
                {form.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={appwriteImageUrl(form.image)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-2 px-4">
                    <PiImage className="h-7 w-7" />
                    {uploading ? 'Envoi en cours…' : 'Choisir une image'}
                  </span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={onImageChange}
                  disabled={busy}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label="Choisir l'image du projet"
                />
              </label>
              {form.image && (
                <p className="text-xs text-white/45">{uploading ? 'Envoi en cours…' : 'Cliquez sur l’image pour la remplacer.'}</p>
              )}
            </div>

            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Titre (FR)" name="name_fr" value={form.name_fr} onChange={onChange} maxLength={200} required />
                <Field label="Titre (EN)" name="name_en" value={form.name_en} onChange={onChange} maxLength={200} required />
              </div>
              <Field
                label="Client"
                name="client"
                value={form.client ?? ''}
                onChange={onChange}
                maxLength={200}
                helperText="Laissez vide pour afficher « Anonyme »."
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Textarea label="Description (FR)" name="description_fr" value={form.description_fr} onChange={onChange} />
                <Textarea label="Description (EN)" name="description_en" value={form.description_en} onChange={onChange} />
              </div>
              <p className="text-xs text-white/45">La version espagnole du site affiche le texte anglais.</p>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-5">
            <button
              type="button"
              onClick={closeForm}
              disabled={isPending}
              className="rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-white/80 transition hover:text-white"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy || !form.image}
              className="rounded-full bg-[#c9a14d] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-black transition hover:bg-[#d8b468] disabled:opacity-50"
            >
              {isPending ? 'Enregistrement…' : editing === 'new' ? 'Ajouter au portfolio' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
        {items.map((item) => (
          <article
            key={item.$id}
            className={`flex min-w-0 flex-col overflow-hidden rounded-3xl border bg-black/35 transition ${
              editing === item.$id ? 'border-[#c9a14d]/70' : 'border-white/10 hover:border-white/20'
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={appwriteImageUrl(item.image)} alt="" className="aspect-[16/10] w-full object-cover" />
            <div className="flex flex-1 flex-col gap-3 p-5">
              <div>
                <h3 className="font-heading text-xl text-white">{item.name_fr}</h3>
                <p className="text-xs text-white/50">{item.name_en}</p>
              </div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#c9a14d]">
                Client : {item.client?.trim() || 'Anonyme'}
              </p>
              <p className="line-clamp-3 text-sm text-white/70">{item.description_fr}</p>
              <div className="mt-auto flex gap-2 border-t border-white/5 pt-4">
                <button
                  type="button"
                  onClick={() => openForm(item)}
                  disabled={busy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/85 transition hover:border-[#c9a14d]/60 hover:text-white disabled:opacity-50"
                >
                  <PiPencilSimple className="h-4 w-4" />
                  Modifier
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item)}
                  disabled={busy}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-red-500/30 text-red-400 transition hover:border-red-500 hover:bg-red-950/40 hover:text-red-200 disabled:opacity-50"
                  title="Supprimer le projet"
                  aria-label={`Supprimer le projet ${item.name_fr}`}
                >
                  <PiTrash className="h-4 w-4" />
                </button>
              </div>
            </div>
          </article>
        ))}

        {items.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-white/15 bg-black/35 p-12 text-center text-sm text-white/60">
            Aucun projet pour l’instant. Ajoutez le premier avec « Nouveau projet ».
          </div>
        )}
      </div>
    </div>
  )
}

const inputClass =
  'rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition focus:border-[rgba(201,161,77,0.55)]'

function Field({
  label,
  helperText,
  ...props
}: { label: string; helperText?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-2 text-sm text-white/80">
      <span className="text-[11px] uppercase tracking-[0.35em] text-white/50">{label}</span>
      <input className={inputClass} {...props} />
      {helperText && <span className="text-xs text-white/45">{helperText}</span>}
    </label>
  )
}

function Textarea({ label, ...props }: { label: string } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="flex flex-col gap-2 text-sm text-white/80">
      <span className="text-[11px] uppercase tracking-[0.35em] text-white/50">{label}</span>
      <textarea className={inputClass} rows={6} maxLength={2000} required {...props} />
    </label>
  )
}
