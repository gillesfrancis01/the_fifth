import SettingsForm from '@/components/admin/SettingsForm'
import { loadSiteSettings } from '@/utils/siteSettings'

export const dynamic = 'force-dynamic'

export default async function AdminSettingsPage() {
  const settings = await loadSiteSettings()

  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-8">
        <div className="absolute inset-0 w-[70vw] bg-[radial-gradient(circle_at_top,rgba(201,161,77,0.12),transparent_70%)]" />
        <div className="relative space-y-4">
          <span className="inline-flex w-fit items-center rounded-full border border-white/20 bg-black/50 px-4 py-1 text-[11px] uppercase tracking-[0.4em] text-white/70">
            Réglages
          </span>
          <h1 className="font-heading text-4xl text-main">Paramètres</h1>
          <p className="max-w-2xl text-sm text-white/70">Les coordonnées affichées sur le site, la fenêtre infolettre et l’adresse des alertes.</p>
        </div>
      </section>
      <SettingsForm initial={settings} senderEmail={process.env.TICKETING_EMAIL_FROM || 'info@thefifthevent.com'} />
    </div>
  )
}
