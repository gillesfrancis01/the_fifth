'use client'

import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * Fixed position for a dropdown rendered in a portal, right under `anchor`.
 * The admin header clips its overflow, so dropdowns cannot live inside it.
 */
export function useAnchoredPanel(anchor: RefObject<HTMLElement | null>, open: boolean, width: number) {
  const [style, setStyle] = useState<React.CSSProperties>({ display: 'none' })

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect()
      if (!rect) return
      const gutter = 12
      const panelWidth = Math.min(width, window.innerWidth - gutter * 2)
      // Align the panel's right edge with the anchor's, but keep it on screen.
      const left = Math.max(gutter, Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - gutter))
      setStyle({ position: 'fixed', top: rect.bottom + 8, left, width: panelWidth, zIndex: 60 })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor, open, width])

  return style
}
