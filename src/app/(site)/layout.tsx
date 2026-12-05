import { ReactNode } from "react"
import Header from "@/components/Header"
import { Footer } from "@/components/Footer"
import SubscriptionModal from "@/components/SubscriptionModal"

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SubscriptionModal />
      <Header />
      {children}
      <Footer />
    </>
  )
}
