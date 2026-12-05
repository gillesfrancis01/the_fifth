'use client'
import { useMemo } from 'react'
import type { PortfolioItem, portfolio } from '@/types'
import { useLanguage } from '@/context/LanguageContext'
import useConstants from '@/hooks/useConstants'
import { appwriteImageUrl } from '@/utils/appwriteImage'

/**
 * Projects to show, in the current language. `items` comes from the server:
 * null means the portfolio could not be loaded, so the built-in projects are shown.
 * French shows the French text; English and Spanish show the English text.
 */
export function usePortfolio(items: PortfolioItem[] | null): portfolio[] {
  const { lang, t } = useLanguage()
  const { Portfolio } = useConstants()

  return useMemo(() => {
    if (!items) return Portfolio
    const fr = lang === 'fr'
    return items.map((item) => ({
      id: item.$id,
      name: fr ? item.name_fr : item.name_en,
      image: appwriteImageUrl(item.image),
      client: item.client?.trim() || t('anonymousClient'),
      description: fr ? item.description_fr : item.description_en,
    }))
  }, [items, lang, t, Portfolio])
}

export default usePortfolio
