import { NextResponse } from 'next/server'
import {
  isAdminAnalyticsPath,
  sanitizeEngagedSeconds,
  sanitizeScrollPercent,
} from '@/lib/analytics-insights'
import { isAllowedAnalyticsOrigin } from '@/lib/analytics-origin'
import { createAnalyticsEvent } from '@/lib/analytics-repository'
import {
  ANALYTICS_EVENT_TYPES,
  type AnalyticsEventInput,
  type AnalyticsEventType,
  type ScrollDepthPercent,
} from '@/lib/analytics-types'

export const runtime = 'nodejs'

function text(value: unknown, max = 500) {
  return String(value || '').trim().slice(0, max)
}

export async function POST(request: Request) {
  if (!isAllowedAnalyticsOrigin(request)) {
    return NextResponse.json({ accepted: false }, { status: 403 })
  }
  try {
    const body = await request.json() as Record<string, unknown>
    const type = text(body.type, 40) as AnalyticsEventType
    const sessionId = text(body.sessionId, 100)
    const path = text(body.path, 500)
    if (!ANALYTICS_EVENT_TYPES.includes(type) || !sessionId || !path.startsWith('/') || isAdminAnalyticsPath(path)) {
      return NextResponse.json({ accepted: false }, { status: 400 })
    }

    let scrollPercent: ScrollDepthPercent | undefined
    if (type === 'scroll_depth') {
      scrollPercent = sanitizeScrollPercent(body.scrollPercent)
      if (scrollPercent === undefined) {
        return NextResponse.json({ accepted: false }, { status: 400 })
      }
    }

    let engagedSeconds: number | undefined
    if (type === 'engaged_time') {
      engagedSeconds = sanitizeEngagedSeconds(body.engagedSeconds)
      if (engagedSeconds === undefined) {
        return NextResponse.json({ accepted: false }, { status: 400 })
      }
    }

    const utmInput = body.utm && typeof body.utm === 'object' ? body.utm as Record<string, unknown> : {}
    const event: AnalyticsEventInput = {
      type,
      sessionId,
      path,
      referrer: text(body.referrer, 1000),
      postId: text(body.postId, 100) || undefined,
      productId: text(body.productId, 100) || undefined,
      ...(scrollPercent !== undefined ? { scrollPercent } : {}),
      ...(engagedSeconds !== undefined ? { engagedSeconds } : {}),
      utm: {
        source: text(utmInput.source, 120) || undefined,
        medium: text(utmInput.medium, 120) || undefined,
        campaign: text(utmInput.campaign, 160) || undefined,
        term: text(utmInput.term, 160) || undefined,
        content: text(utmInput.content, 160) || undefined,
      },
    }
    const stored = await createAnalyticsEvent(event)
    return NextResponse.json({ accepted: true, stored }, { status: 202 })
  } catch (error) {
    console.error('[analytics/events]', error)
    return NextResponse.json({ accepted: false }, { status: 202 })
  }
}
