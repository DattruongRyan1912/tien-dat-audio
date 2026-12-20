'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { isAdminAnalyticsPath } from '@/lib/analytics-insights'
import {
  SCROLL_DEPTH_MILESTONES,
  type AnalyticsEventType,
  type ScrollDepthPercent,
} from '@/lib/analytics-types'

const SESSION_KEY = 'tda_analytics_session'
const LANDING_KEY = 'tda_landing_context'

function sessionId() {
  const current = window.sessionStorage.getItem(SESSION_KEY)
  if (current) return current
  const next = crypto.randomUUID()
  window.sessionStorage.setItem(SESSION_KEY, next)
  return next
}

export function getAttributionContext() {
  const params = new URLSearchParams(window.location.search)
  const current = {
    landingPath: `${window.location.pathname}${window.location.search}`.slice(0, 500),
    referrer: document.referrer.slice(0, 1000),
    sessionId: sessionId(),
    utm: {
      source: params.get('utm_source') || '',
      medium: params.get('utm_medium') || '',
      campaign: params.get('utm_campaign') || '',
      term: params.get('utm_term') || '',
      content: params.get('utm_content') || '',
    },
  }
  const stored = window.sessionStorage.getItem(LANDING_KEY)
  if (stored) {
    try { return JSON.parse(stored) as typeof current } catch { /* replace invalid client storage */ }
  }
  window.sessionStorage.setItem(LANDING_KEY, JSON.stringify(current))
  return current
}

export interface TrackSiteEventDetail {
  postId?: string
  productId?: string
  path?: string
  scrollPercent?: ScrollDepthPercent
  engagedSeconds?: number
}

export function trackSiteEvent(type: AnalyticsEventType, detail: TrackSiteEventDetail = {}) {
  const path = detail.path || window.location.pathname
  if (isAdminAnalyticsPath(path)) return
  const context = getAttributionContext()
  const payload = JSON.stringify({
    type,
    sessionId: context.sessionId,
    path,
    referrer: context.referrer,
    utm: context.utm,
    ...(detail.postId ? { postId: detail.postId } : {}),
    ...(detail.productId ? { productId: detail.productId } : {}),
    ...(detail.scrollPercent !== undefined ? { scrollPercent: detail.scrollPercent } : {}),
    ...(detail.engagedSeconds !== undefined ? { engagedSeconds: detail.engagedSeconds } : {}),
  })
  if (navigator.sendBeacon) {
    navigator.sendBeacon('/api/analytics/events', new Blob([payload], { type: 'application/json' }))
  } else {
    void fetch('/api/analytics/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true })
  }
}

export default function SiteAnalytics() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname || isAdminAnalyticsPath(pathname)) return
    const pagePath = pathname
    getAttributionContext()
    trackSiteEvent('page_view', { path: pagePath })

    // Scroll depth milestones (25/50/75/100) using true scrollable range, deduplicated per pathname mount
    const firedMilestones = new Set<ScrollDepthPercent>()
    let rafId: number | null = null

    const evaluateScroll = () => {
      rafId = null
      const scrollable = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      if (scrollable <= 0) return
      const percent = window.scrollY >= scrollable - 2 ? 100 : (window.scrollY / scrollable) * 100
      for (const milestone of SCROLL_DEPTH_MILESTONES) {
        if (percent >= milestone && !firedMilestones.has(milestone)) {
          firedMilestones.add(milestone)
          trackSiteEvent('scroll_depth', { path: pagePath, scrollPercent: milestone })
        }
      }
    }

    const onScroll = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(evaluateScroll)
    }

    window.addEventListener('scroll', onScroll, { passive: true })

    // Active visible engaged time, flushed at most once per pathname mount when >= 5s (capped 1800s)
    let visibleStartedAt: number | null = document.visibilityState === 'visible' ? Date.now() : null
    let accumulatedMs = 0
    let engagedFlushed = false

    const flushEngagedTime = () => {
      if (engagedFlushed) return
      if (visibleStartedAt !== null) {
        accumulatedMs += Math.max(0, Date.now() - visibleStartedAt)
        visibleStartedAt = null
      }
      const seconds = Math.min(1800, Math.round(accumulatedMs / 1000))
      if (seconds >= 5) {
        engagedFlushed = true
        trackSiteEvent('engaged_time', { path: pagePath, engagedSeconds: seconds })
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushEngagedTime()
      } else if (!engagedFlushed && visibleStartedAt === null) {
        visibleStartedAt = Date.now()
      }
    }

    const onPageHide = () => flushEngagedTime()

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      flushEngagedTime()
    }
  }, [pathname])

  useEffect(() => {
    if (!pathname || isAdminAnalyticsPath(pathname)) return
    const pagePath = pathname
    function handleClick(event: MouseEvent) {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-analytics-event]')
      if (!target) return
      const type = target.dataset.analyticsEvent as AnalyticsEventType | undefined
      if (type) trackSiteEvent(type, { path: pagePath, postId: target.dataset.postId, productId: target.dataset.productId })
    }
    document.addEventListener('click', handleClick, { passive: true })
    return () => document.removeEventListener('click', handleClick)
  }, [pathname])

  return null
}
