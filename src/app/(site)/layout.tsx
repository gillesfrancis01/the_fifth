import { ReactNode } from "react"
import Header from "@/components/Header"
import { Footer } from "@/components/Footer"
import SubscriptionModal from "@/components/SubscriptionModal"
import VisitTracker from "@/components/VisitTracker"

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <VisitTracker />
      <SubscriptionModal />
      <Header />
      {children}
      <Footer />
    </>
  )
}
