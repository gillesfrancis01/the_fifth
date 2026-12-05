'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

/** Sends one anonymous page view per page change (no cookie). Skipped when the browser asks not to be tracked. */
export default function VisitTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
    if (nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return

    const body = JSON.stringify({ path: pathname })
    try {
      if (!nav.sendBeacon?.('/api/visit', new Blob([body], { type: 'application/json' }))) {
        fetch('/api/visit', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {})
      }
    } catch {
      // Counting visits must never break the page.
    }
  }, [pathname])

  return null
}
