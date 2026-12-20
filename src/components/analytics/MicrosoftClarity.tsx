'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import {
  isAdminAnalyticsPath,
  scheduleClarityLoad,
  validateClarityProjectId,
} from '@/lib/analytics-insights'

type ClarityWindow = Window & {
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[][] }
}

const CLARITY_SCRIPT_ID = 'tda-clarity-script'

function injectClarityScript(safeId: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (isAdminAnalyticsPath(window.location.pathname)) return
  if (document.getElementById(CLARITY_SCRIPT_ID)) return

  const win = window as ClarityWindow
  if (typeof win.clarity !== 'function') {
    const queue: unknown[][] = []
    const stub = Object.assign((...args: unknown[]) => {
      queue.push(args)
    }, { q: queue })
    win.clarity = stub
  }

  const script = document.createElement('script')
  script.id = CLARITY_SCRIPT_ID
  script.async = true
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(safeId)}`
  document.head.appendChild(script)
}

export default function MicrosoftClarity({ projectId }: { projectId: string }) {
  const pathname = usePathname()

  useEffect(() => {
    const safeId = validateClarityProjectId(projectId)
    if (!safeId || !pathname || isAdminAnalyticsPath(pathname)) return
    if (document.getElementById(CLARITY_SCRIPT_ID)) return
    return scheduleClarityLoad(window, () => injectClarityScript(safeId))
  }, [projectId, pathname])

  return null
}
