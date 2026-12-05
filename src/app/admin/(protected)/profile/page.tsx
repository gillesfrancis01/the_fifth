import ChangePasswordForm from '@/components/admin/ChangePasswordForm'

export const dynamic = 'force-dynamic'

export default function AdminProfilePage() {
  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-8">
        <div className="absolute inset-0 w-[70vw] bg-[radial-gradient(circle_at_top,rgba(201,161,77,0.12),transparent_70%)]" />
        <div className="relative space-y-4">
          <span className="inline-flex w-fit items-center rounded-full border border-white/20 bg-black/50 px-4 py-1 text-[11px] uppercase tracking-[0.4em] text-white/70">
            Compte
          </span>
          <h1 className="font-heading text-4xl text-main">Profil</h1>
          <p className="max-w-2xl text-sm text-white/70">L’accès à l’admin est protégé par un mot de passe partagé par l’équipe.</p>
        </div>
      </section>
      <ChangePasswordForm />
    </div>
  )
}
