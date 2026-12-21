import { SCROLL_DEPTH_MILESTONES, type ScrollDepthPercent } from './analytics-types'

const CLARITY_ID_PATTERN = /^[a-zA-Z0-9]{6,20}$/
const ADMIN_PATH_PATTERN = /^\/admin(?:\/|\?|#|$)/
const GOOGLE_DOMAIN_PATTERN = /(?:^|\.)google\.(?:com|com\.vn|vn|co\.[a-z]{2})$/
const FACEBOOK_DOMAIN_PATTERN = /(?:^|\.)(?:facebook\.com|fb\.com|fb\.me|messenger\.com|instagram\.com)$/
const ZALO_DOMAIN_PATTERN = /(?:^|\.)(?:zalo\.me|zalo\.vn)$/
const BING_DOMAIN_PATTERN = /(?:^|\.)bing\.com$/

export function isAdminAnalyticsPath(path: unknown): boolean {
  if (typeof path !== 'string') return false
  return ADMIN_PATH_PATTERN.test(path.trim())
}

export const ALLOWED_DASHBOARD_DAYS = [7, 30, 90] as const
export type DashboardDays = (typeof ALLOWED_DASHBOARD_DAYS)[number]

export interface PeriodDelta {
  delta: number
  percent: number | null
}

export function parseDashboardDays(raw: unknown): DashboardDays {
  if (typeof raw === 'number') {
    return ALLOWED_DASHBOARD_DAYS.includes(raw as DashboardDays) ? (raw as DashboardDays) : 30
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!/^(7|30|90)$/.test(trimmed)) return 30
    return Number(trimmed) as DashboardDays
  }
  return 30
}

export function computePeriodDelta(current: number, previous: number): PeriodDelta {
  const safeCurrent = Number.isFinite(current) ? current : 0
  const safePrevious = Number.isFinite(previous) ? previous : 0
  const delta = Number((safeCurrent - safePrevious).toFixed(1))
  if (safePrevious === 0) {
    return { delta, percent: null }
  }
  const percent = Number((((safeCurrent - safePrevious) / Math.abs(safePrevious)) * 100).toFixed(1))
  return { delta, percent }
}

export function formatPeriodDelta(result: PeriodDelta): string {
  const delta = Number.isFinite(result.delta) ? result.delta : 0
  if (delta === 0) return '0'
  const sign = delta > 0 ? '+' : ''
  if (result.percent === null || !Number.isFinite(result.percent)) {
    return `${sign}${delta}`
  }
  const pctSign = result.percent > 0 ? '+' : ''
  return `${sign}${delta} (${pctSign}${result.percent}%)`
}

export function buildClarityRecordingsUrl(rawProjectId: unknown): string | null {
  const id = validateClarityProjectId(rawProjectId)
  if (!id) return null
  return `https://clarity.microsoft.com/projects/view/${id}/recordings`
}

export function validateClarityProjectId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  return CLARITY_ID_PATTERN.test(trimmed) ? trimmed : ''
}

function stripWww(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '')
}

export function classifyTrafficSource(referrer: string, utmSource = '', siteHost = ''): string {
  const normalizedUtm = String(utmSource || '').trim().toLowerCase()
  if (normalizedUtm) {
    if (normalizedUtm.includes('google')) return 'Google Search'
    if (/(?:facebook|fb|meta|instagram)/.test(normalizedUtm)) return 'Facebook'
    if (normalizedUtm.includes('zalo')) return 'Zalo'
    if (normalizedUtm.includes('bing')) return 'Bing'
    return String(utmSource).trim().slice(0, 60)
  }

  const trimmedRef = String(referrer || '').trim()
  if (!trimmedRef) return 'Trực tiếp'

  try {
    const parsed = new URL(trimmedRef)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'Trực tiếp'
    const host = stripWww(parsed.hostname)
    if (!host) return 'Trực tiếp'

    const normalizedSite = stripWww(String(siteHost || '').trim())
    if (normalizedSite && (host === normalizedSite || host.endsWith(`.${normalizedSite}`))) {
      return 'Nội bộ'
    }
    if (GOOGLE_DOMAIN_PATTERN.test(host)) return 'Google Search'
    if (FACEBOOK_DOMAIN_PATTERN.test(host)) return 'Facebook'
    if (ZALO_DOMAIN_PATTERN.test(host)) return 'Zalo'
    if (BING_DOMAIN_PATTERN.test(host)) return 'Bing'
    return host
  } catch {
    return 'Trực tiếp'
  }
}

export function sanitizeScrollPercent(value: unknown): ScrollDepthPercent | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined
  return SCROLL_DEPTH_MILESTONES.includes(value as ScrollDepthPercent)
    ? (value as ScrollDepthPercent)
    : undefined
}

export function sanitizeEngagedSeconds(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) return undefined
  if (value < 1 || value > 1800) return undefined
  return value
}

export function computePercentage(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part <= 0) return 0
  return Math.min(100, Number(((part / total) * 100).toFixed(1)))
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0
  if (safe < 60) return `${safe}s`
  const minutes = Math.floor(safe / 60)
  const remainder = safe % 60
  return `${minutes}m ${remainder}s`
}

export interface TrafficSourceRow {
  source: string
  sessions: number
  intentSessions: number
  conversionRate: number
}

export function aggregateTrafficSources(
  sessions: Array<{ source: string; hasIntent: boolean }>,
  limit = 8,
): TrafficSourceRow[] {
  const buckets = new Map<string, { sessions: number; intentSessions: number }>()
  for (const session of sessions) {
    const label = String(session.source || 'Trực tiếp').trim() || 'Trực tiếp'
    const current = buckets.get(label) || { sessions: 0, intentSessions: 0 }
    current.sessions += 1
    if (session.hasIntent) current.intentSessions += 1
    buckets.set(label, current)
  }

  return Array.from(buckets.entries())
    .map(([source, counts]) => ({
      source,
      sessions: counts.sessions,
      intentSessions: counts.intentSessions,
      conversionRate: computePercentage(counts.intentSessions, counts.sessions),
    }))
    .sort((a, b) => b.sessions - a.sessions || b.intentSessions - a.intentSessions || a.source.localeCompare(b.source))
    .slice(0, Math.max(0, limit))
}

export interface ClaritySchedulerTarget<THandle = number> {
  addEventListener: (event: string, listener: () => void, options?: AddEventListenerOptions) => void
  removeEventListener: (event: string, listener: () => void) => void
  setTimeout: (callback: () => void, delayMs: number) => THandle
  clearTimeout: (handle: THandle | undefined) => void
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
  cancelIdleCallback?: (handle: number) => void
}

const CLARITY_TRIGGER_EVENTS = ['pointerdown', 'keydown', 'scroll'] as const

export function scheduleClarityLoad<THandle = number>(
  target: ClaritySchedulerTarget<THandle>,
  load: () => void,
  idleTimeoutMs = 3000,
): () => void {
  let triggered = false
  let timerHandle: THandle | undefined
  let idleHandle: number | null = null

  const cleanup = () => {
    for (const event of CLARITY_TRIGGER_EVENTS) {
      target.removeEventListener(event, trigger)
    }
    if (timerHandle !== undefined) {
      target.clearTimeout(timerHandle)
      timerHandle = undefined
    }
    if (idleHandle !== null && target.cancelIdleCallback) {
      target.cancelIdleCallback(idleHandle)
      idleHandle = null
    }
  }

  const trigger = () => {
    if (triggered) return
    triggered = true
    cleanup()
    load()
  }

  for (const event of CLARITY_TRIGGER_EVENTS) {
    target.addEventListener(event, trigger, { once: true, passive: true })
  }

  if (typeof target.requestIdleCallback === 'function') {
    idleHandle = target.requestIdleCallback(trigger, { timeout: idleTimeoutMs })
  } else {
    timerHandle = target.setTimeout(trigger, idleTimeoutMs)
  }

  return cleanup
}
