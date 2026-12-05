import { ReactNode } from "react"
import Header from "@/components/Header"
import { Footer } from "@/components/Footer"
import SubscriptionModal from "@/components/SubscriptionModal"
import VisitTracker from "@/components/VisitTracker"
import { SiteSettingsProvider } from "@/context/SiteSettingsContext"
import { loadSiteSettings } from "@/utils/siteSettings"

export default async function SiteLayout({ children }: { children: ReactNode }) {
  // Contact details and the newsletter pop-up come from Admin › Paramètres
  // (pages are regenerated when the settings are saved).
  const { alertEmail: _alertEmail, ...settings } = await loadSiteSettings()
  void _alertEmail

  return (
    <SiteSettingsProvider value={settings}>
      <VisitTracker />
      {settings.newsletterEnabled && <SubscriptionModal delaySeconds={settings.newsletterDelaySeconds} />}
      <Header />
      {children}
      <Footer />
    </SiteSettingsProvider>
  )
}
