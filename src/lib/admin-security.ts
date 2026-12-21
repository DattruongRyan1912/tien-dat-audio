import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminSession, getSessionCookieName, verifyAdminCredentials } from '@/lib/auth'
import { recordAdminAuditLog, type AuditLogInput } from '@/lib/audit-log'
import { getContactClientKey, createContactRateLimiter } from '@/lib/contact-guard'

export const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000
export const ADMIN_LOGIN_MAX_FAILURES = 5
export const ADMIN_LOGIN_MAX_BUCKETS = 2000
export const ZALO_TEST_COOLDOWN_MS = 30_000
export const ZALO_TEST_MAX_BUCKETS = 500

export function createZaloTestRateLimiter(options: {
  windowMs?: number
  maxBuckets?: number
  now?: () => number
} = {}) {
  return createContactRateLimiter({
    windowMs: options.windowMs ?? ZALO_TEST_COOLDOWN_MS,
    maxRequests: 1,
    maxBuckets: options.maxBuckets ?? ZALO_TEST_MAX_BUCKETS,
    now: options.now,
  })
}

export interface LoginLimitCheckResult {
  allowed: boolean
  retryAfter: number
}

type FailureBucket = {
  failures: number
  resetAt: number
}

export function createAdminLoginRateLimiter(options: {
  windowMs?: number
  maxFailures?: number
  maxBuckets?: number
  now?: () => number
} = {}) {
  const windowMs = options.windowMs ?? ADMIN_LOGIN_WINDOW_MS
  const maxFailures = options.maxFailures ?? ADMIN_LOGIN_MAX_FAILURES
  const maxBuckets = options.maxBuckets ?? ADMIN_LOGIN_MAX_BUCKETS
  const nowFn = options.now ?? Date.now
  const buckets = new Map<string, FailureBucket>()

  function evictIfNeeded(now: number, protectedKey: string) {
    if (buckets.size < maxBuckets || buckets.has(protectedKey)) return
    for (const [k, b] of buckets) {
      if (b.resetAt <= now) buckets.delete(k)
    }
    if (buckets.size < maxBuckets) return

    // Prefer evicting unlocked buckets first so junk username spam cannot wipe active lockouts
    for (const [k, b] of buckets) {
      if (b.failures < maxFailures) {
        buckets.delete(k)
        if (buckets.size < maxBuckets) return
      }
    }
  }

  function check(key: string): LoginLimitCheckResult {
    const now = nowFn()
    const bucket = buckets.get(key)
    if (!bucket) return { allowed: true, retryAfter: 0 }
    if (bucket.resetAt <= now) {
      buckets.delete(key)
      return { allowed: true, retryAfter: 0 }
    }
    if (bucket.failures >= maxFailures) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
    }
    return { allowed: true, retryAfter: 0 }
  }

  function recordFailure(key: string): LoginLimitCheckResult {
    const now = nowFn()
    const existing = buckets.get(key)
    if (!existing || existing.resetAt <= now) {
      evictIfNeeded(now, key)
      // If every single slot is currently actively locked, do not drop an active lockout for an unknown key
      if (buckets.size >= maxBuckets && !buckets.has(key)) {
        return { allowed: true, retryAfter: 0 }
      }
      buckets.set(key, { failures: 1, resetAt: now + windowMs })
      return { allowed: 1 < maxFailures, retryAfter: 1 >= maxFailures ? Math.ceil(windowMs / 1000) : 0 }
    }

    existing.failures += 1
    if (existing.failures >= maxFailures) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) }
    }
    return { allowed: true, retryAfter: 0 }
  }

  function reset(key: string) {
    buckets.delete(key)
  }

  return { check, recordFailure, reset, size: () => buckets.size }
}

const defaultLoginLimiter = createAdminLoginRateLimiter()

export function buildLoginRateLimitKey(request: Request, username: string): string {
  const ipHash = getContactClientKey(request)
  const normUser = username.trim().toLowerCase()
  return createHash('sha256').update(`${ipHash}:${normUser}`).digest('hex')
}

export interface HandleAdminLoginDeps {
  limiter?: ReturnType<typeof createAdminLoginRateLimiter>
  verifyCredentials?: (username: string, password: string) => Promise<boolean>
  createSession?: (username: string) => string
  recordAudit?: (input: AuditLogInput) => Promise<boolean>
}

export async function handleAdminLogin(request: Request, deps: HandleAdminLoginDeps = {}): Promise<NextResponse> {
  const limiter = deps.limiter ?? defaultLoginLimiter
  const verifyCredentials = deps.verifyCredentials ?? verifyAdminCredentials
  const createSession = deps.createSession ?? createAdminSession
  const recordAudit = deps.recordAudit ?? recordAdminAuditLog

  let body: { username?: unknown; password?: unknown }
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { success: false, error: 'Dữ liệu đăng nhập không hợp lệ' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    body = parsed as { username?: unknown; password?: unknown }
  } catch {
    return NextResponse.json(
      { success: false, error: 'JSON đăng nhập không hợp lệ' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const username = String(body.username ?? '').trim()
  const password = String(body.password ?? '')
  const actorLabel = username.slice(0, 80) || 'anonymous'
  const limitKey = buildLoginRateLimitKey(request, username)

  const check = limiter.check(limitKey)
  if (!check.allowed) {
    await recordAudit({
      actor: actorLabel,
      action: 'auth.login_rate_limited',
      targetType: 'auth',
      summary: 'Đăng nhập bị tạm khóa do quá số lần thử',
      meta: { retryAfterSeconds: check.retryAfter },
    })
    return NextResponse.json(
      { success: false, error: `Đăng nhập tạm khóa. Vui lòng thử lại sau ${check.retryAfter} giây.` },
      { status: 429, headers: { 'Retry-After': String(check.retryAfter), 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const ok =
      username.length > 0 &&
      username.length <= 80 &&
      password.length <= 200 &&
      (await verifyCredentials(username, password))

    if (!ok) {
      limiter.recordFailure(limitKey)
      await recordAudit({
        actor: actorLabel,
        action: 'auth.login_failed',
        targetType: 'auth',
        summary: 'Đăng nhập quản trị thất bại',
      })
      return NextResponse.json(
        { success: false, error: 'Tên đăng nhập hoặc mật khẩu không đúng' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    limiter.reset(limitKey)
    await recordAudit({
      actor: username,
      action: 'auth.login_success',
      targetType: 'auth',
      summary: 'Đăng nhập quản trị thành công',
    })

    const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } })
    response.cookies.set(getSessionCookieName(), createSession(username), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 8,
      path: '/',
    })
    response.cookies.delete('admin-auth')
    return response
  } catch (error) {
    console.error('[admin/login]', error instanceof Error ? error.name : 'unknown_error')
    return NextResponse.json(
      { success: false, error: 'Đã xảy ra lỗi khi đăng nhập' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
