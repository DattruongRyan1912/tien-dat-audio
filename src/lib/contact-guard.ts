import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { LeadInput } from '@/lib/admin-repository'
import type { ZaloNotifyResult } from '@/lib/zalo-lead-notifier'

export const MAX_CONTACT_PAYLOAD_BYTES = 12_000
export const CONTACT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
export const CONTACT_RATE_LIMIT_MAX = 5
const DEFAULT_MAX_BUCKETS = 2000

export interface RateLimitResult {
  allowed: boolean
  retryAfter: number
}

export function createContactRateLimiter(options: {
  windowMs?: number
  maxRequests?: number
  maxBuckets?: number
  now?: () => number
} = {}) {
  const windowMs = options.windowMs ?? CONTACT_RATE_LIMIT_WINDOW_MS
  const maxRequests = options.maxRequests ?? CONTACT_RATE_LIMIT_MAX
  const maxBuckets = options.maxBuckets ?? DEFAULT_MAX_BUCKETS
  const nowFn = options.now ?? Date.now
  const buckets = new Map<string, { count: number; resetAt: number }>()

  function consume(key: string): RateLimitResult {
    const now = nowFn()
    if (buckets.size >= maxBuckets) {
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(bucketKey)
      }
      while (buckets.size >= maxBuckets && !buckets.has(key)) {
        const oldestKey = buckets.keys().next().value
        if (oldestKey === undefined) break
        buckets.delete(oldestKey)
      }
    }

    const current = buckets.get(key)
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs })
      return { allowed: true, retryAfter: 0 }
    }
    if (current.count >= maxRequests) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) }
    }
    current.count += 1
    return { allowed: true, retryAfter: 0 }
  }

  return {
    consume,
    size: () => buckets.size,
  }
}

const defaultRateLimiter = createContactRateLimiter()

export function consumeContactRateLimit(key: string): RateLimitResult {
  return defaultRateLimiter.consume(key)
}

export function getContactClientKey(request: Request): string {
  const raw = request.headers.get('cf-connecting-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0]
    || 'unknown'
  return createHash('sha256').update(raw.trim()).digest('hex')
}

export function isHoneypotTriggered(body: Record<string, unknown>): boolean {
  const value = body.website
  if (typeof value !== 'string') return false
  return value.trim().length > 0
}

export function normalizeContactPhone(raw: unknown): string {
  return String(raw ?? '').replace(/[\s.\-()]+/g, '').trim()
}

function clean(value: unknown, max = 500): string {
  return String(value ?? '').trim().slice(0, max)
}

function cleanAttribution(value: unknown): LeadInput['attribution'] {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const utmInput = input.utm && typeof input.utm === 'object' && !Array.isArray(input.utm) ? input.utm as Record<string, unknown> : {}
  return {
    landingPath: clean(input.landingPath, 500),
    referrer: clean(input.referrer, 1000),
    sessionId: clean(input.sessionId, 100),
    articleId: clean(input.articleId, 100),
    productId: clean(input.productId, 100),
    utm: {
      source: clean(utmInput.source, 120),
      medium: clean(utmInput.medium, 120),
      campaign: clean(utmInput.campaign, 160),
      term: clean(utmInput.term, 160),
      content: clean(utmInput.content, 160),
    },
  }
}

export type SavedLead = LeadInput & {
  id: string
  status: string
  createdAt: string
  updatedAt: string
}

export interface ContactSubmissionDeps {
  hasMongoConfig: () => boolean
  consumeRateLimit: (key: string) => RateLimitResult
  createLead: (input: LeadInput) => Promise<SavedLead>
  hasRecentLeadByPhone: (phone: string, excludeId?: string, windowDays?: number) => Promise<boolean>
  notifyNewLead: (lead: SavedLead, options: { isDuplicatePhone: boolean }) => Promise<ZaloNotifyResult>
}

export async function handleContactSubmission(
  request: Request,
  deps: ContactSubmissionDeps,
): Promise<Response> {
  const contentLengthHeader = Number(request.headers.get('content-length') || 0)
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_CONTACT_PAYLOAD_BYTES) {
    return NextResponse.json({ error: 'Nội dung gửi lên quá lớn' }, { status: 413 })
  }

  const rate = deps.consumeRateLimit(getContactClientKey(request))
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfter) } },
    )
  }

  let body: Record<string, unknown>
  try {
    const rawBody = await request.text()
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_CONTACT_PAYLOAD_BYTES) {
      return NextResponse.json({ error: 'Nội dung gửi lên quá lớn' }, { status: 413 })
    }
    const parsed: unknown = JSON.parse(rawBody)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Dữ liệu liên hệ không hợp lệ' }, { status: 400 })
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Dữ liệu liên hệ không hợp lệ' }, { status: 400 })
  }

  if (isHoneypotTriggered(body)) {
    return NextResponse.json(
      { success: true, id: randomBytes(12).toString('hex') },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const name = clean(body.name, 100)
    const phone = normalizeContactPhone(body.phone).slice(0, 30)
    const email = clean(body.email, 160)
    const message = clean(body.message, 2000)

    if (name.length < 2 || !/^0[0-9]{9,10}$/.test(phone)) {
      return NextResponse.json({ error: 'Vui lòng nhập họ tên và số điện thoại hợp lệ' }, { status: 400 })
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Email không hợp lệ' }, { status: 400 })
    }
    if (!deps.hasMongoConfig()) {
      return NextResponse.json({ error: 'Hệ thống liên hệ chưa kết nối MongoDB' }, { status: 503 })
    }

    const lead = await deps.createLead({
      name,
      phone,
      email: email || undefined,
      interest: clean(body.interest, 120),
      budget: clean(body.budget, 80),
      message,
      source: clean(body.source, 80) || 'website',
      attribution: cleanAttribution(body.attribution),
    })

    let isDuplicatePhone = false
    try {
      isDuplicatePhone = await deps.hasRecentLeadByPhone(phone, lead.id, 7)
    } catch {
      console.warn('[contact] Duplicate phone check skipped due to repository error')
    }

    try {
      await deps.notifyNewLead(lead, { isDuplicatePhone })
    } catch {
      console.error('[contact] Lead notification failed safely')
    }

    return NextResponse.json(
      { success: true, id: lead.id },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    console.error('[contact] Lead submission failed')
    return NextResponse.json({ error: 'Không thể gửi yêu cầu lúc này' }, { status: 500 })
  }
}
