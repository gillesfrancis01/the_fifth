import React from 'react'
import PortfolioManager from '@/components/admin/PortfolioManager'
import { getPortfolio } from '@/app/actions/portfolio'

export const dynamic = 'force-dynamic'

export default async function AdminPortfolioPage() {
  const items = await getPortfolio()

  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-black/40 p-8">
        <div className="absolute inset-0 w-[70vw] bg-[radial-gradient(circle_at_top,rgba(201,161,77,0.12),transparent_70%)]" />
        <div className="relative space-y-5">
          <span className="inline-flex w-fit items-center rounded-full border border-white/20 bg-black/50 px-4 py-1 text-[11px] uppercase tracking-[0.4em] text-white/70">
            Réalisations
          </span>
          <h1 className="font-heading text-4xl text-main">Portfolio</h1>
          <p className="max-w-2xl text-sm text-white/70">
            Les projets affichés sur l’accueil, la page Portfolio et la page Services. Chaque modification est visible
            sur le site public en quelques secondes.
          </p>
        </div>
      </section>

      {items === null ? (
        <p className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Impossible de charger le portfolio depuis Appwrite. Le site affiche en attendant les projets intégrés.
        </p>
      ) : (
        <PortfolioManager items={items} />
      )}
    </div>
  )
}
