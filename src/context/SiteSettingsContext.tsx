'use client'

import React, { createContext, useContext } from 'react'
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from '@/utils/siteSettingsShared'

/** Settings the public pages need (the alert email stays on the server). */
export type PublicSiteSettings = Omit<SiteSettings, 'alertEmail'>

const { alertEmail: _ignored, ...publicDefaults } = DEFAULT_SITE_SETTINGS
void _ignored

const SiteSettingsContext = createContext<PublicSiteSettings>(publicDefaults)

export function SiteSettingsProvider({ value, children }: { value: PublicSiteSettings; children: React.ReactNode }) {
  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>
}

export function useSiteSettings(): PublicSiteSettings {
  return useContext(SiteSettingsContext)
}
