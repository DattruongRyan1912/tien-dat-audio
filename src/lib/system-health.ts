import { createZaloTestRateLimiter } from '@/lib/admin-security'
import { validateClarityProjectId } from '@/lib/analytics-insights'
import { recordAdminAuditLog, type AuditLogInput } from '@/lib/audit-log'
import { getDb, hasMongoConfig } from '@/lib/mongodb'
import {
  notifyNewLeadViaZalo,
  validateZaloBotToken,
  validateZaloChatId,
  type LeadNotificationPayload,
  type ZaloNotifyResult,
} from '@/lib/zalo-lead-notifier'

export type SystemHealthErrorCode = 'MONGODB_NOT_CONFIGURED' | 'PING_FAILED' | 'PING_TIMEOUT'

export interface SystemHealthReport {
  nodeEnv: string
  checkedAt: string
  mongodb: {
    configured: boolean
    ok: boolean
    latencyMs: number | null
    errorCode: SystemHealthErrorCode | null
  }
  zalo: {
    configured: boolean
    valid: boolean
    tokenConfigured: boolean
    chatIdConfigured: boolean
  }
  clarity: {
    configured: boolean
    valid: boolean
  }
  deepseek: {
    configured: boolean
  }
  sessionSecret: {
    configured: boolean
  }
}

const defaultZaloTestLimiter = createZaloTestRateLimiter()

async function defaultPingMongo(): Promise<number> {
  const started = Date.now()
  const db = await getDb()
  await db.command({ ping: 1 }, { timeoutMS: 3000 })
  return Math.max(0, Date.now() - started)
}

export async function getSystemHealth(
  deps: {
    env?: Record<string, string | undefined>
    hasMongo?: () => boolean
    pingMongo?: () => Promise<number>
  } = {},
): Promise<SystemHealthReport> {
  const env = deps.env ?? process.env
  const hasMongo = deps.hasMongo ?? hasMongoConfig
  const pingMongo = deps.pingMongo ?? defaultPingMongo

  const mongoConfigured = hasMongo()
  let mongodb: SystemHealthReport['mongodb']

  if (!mongoConfigured) {
    mongodb = { configured: false, ok: false, latencyMs: null, errorCode: 'MONGODB_NOT_CONFIGURED' }
  } else {
    try {
      const latencyMs = await pingMongo()
      mongodb = { configured: true, ok: true, latencyMs, errorCode: null }
    } catch (error) {
      const isTimeout = error instanceof Error && /timeout|timed?\s*out/i.test(`${error.name} ${error.message}`)
      mongodb = {
        configured: true,
        ok: false,
        latencyMs: null,
        errorCode: isTimeout ? 'PING_TIMEOUT' : 'PING_FAILED',
      }
    }
  }

  const rawZaloToken = env.ZALO_BOT_TOKEN ?? ''
  const rawZaloChatId = env.ZALO_BOT_CHAT_ID ?? ''
  const tokenConfigured = rawZaloToken.trim().length > 0
  const chatIdConfigured = rawZaloChatId.trim().length > 0
  const zaloConfigured = tokenConfigured || chatIdConfigured
  const zaloValid = Boolean(validateZaloBotToken(rawZaloToken) && validateZaloChatId(rawZaloChatId))

  const rawClarity = env.NEXT_PUBLIC_CLARITY_ID ?? ''
  const clarityConfigured = rawClarity.trim().length > 0
  const clarityValid = Boolean(validateClarityProjectId(rawClarity))

  return {
    nodeEnv: env.NODE_ENV || 'development',
    checkedAt: new Date().toISOString(),
    mongodb,
    zalo: {
      configured: zaloConfigured,
      valid: zaloValid,
      tokenConfigured,
      chatIdConfigured,
    },
    clarity: {
      configured: clarityConfigured,
      valid: clarityValid,
    },
    deepseek: {
      configured: (env.DEEPSEEK_API_KEY ?? '').trim().length > 0,
    },
    sessionSecret: {
      configured: (env.SESSION_SECRET ?? '').trim().length > 0,
    },
  }
}

export interface ZaloHealthTestResponse {
  status: 200 | 429
  retryAfter?: number
  body: {
    ok: boolean
    sent: boolean
    reason?: string
    messageId?: string
  }
}

export async function runZaloHealthTest(
  actor: string,
  deps: {
    env?: Record<string, string | undefined>
    now?: () => number
    cooldownMs?: number
    limiter?: ReturnType<typeof createZaloTestRateLimiter>
    notifyZalo?: (lead: LeadNotificationPayload, opts: { token?: string; chatId?: string; siteUrl?: string }) => Promise<ZaloNotifyResult>
    recordAudit?: (input: AuditLogInput) => Promise<boolean>
  } = {},
): Promise<ZaloHealthTestResponse> {
  const env = deps.env ?? process.env
  const nowFn = deps.now ?? Date.now
  const limiter = deps.limiter ?? defaultZaloTestLimiter
  const notifyZalo = deps.notifyZalo ?? notifyNewLeadViaZalo
  const recordAudit = deps.recordAudit ?? recordAdminAuditLog

  const now = nowFn()
  const key = actor.trim().toLowerCase() || 'admin'
  const limitResult = limiter.consume(key)
  if (!limitResult.allowed) {
    return {
      status: 429,
      retryAfter: limitResult.retryAfter,
      body: { ok: false, sent: false, reason: 'rate_limited' },
    }
  }
  const result = await notifyZalo(
    {
      id: `health-${now}`,
      name: 'Hệ thống Tiến Đạt Audio',
      phone: '0000000000',
      source: 'admin_health_check',
      message: '[KIỂM TRA HỆ THỐNG] Tin nhắn xác nhận kết nối Zalo Bot từ trang Cài đặt.',
      createdAt: new Date(now).toISOString(),
    },
    {
      token: env.ZALO_BOT_TOKEN ?? '',
      chatId: env.ZALO_BOT_CHAT_ID ?? '',
      siteUrl: env.NEXT_PUBLIC_SITE_URL,
    },
  )

  await recordAudit({
    actor,
    action: 'system.test_zalo',
    targetType: 'system',
    summary: result.sent ? 'Gửi tin kiểm tra Zalo Bot thành công' : `Gửi tin kiểm tra Zalo Bot chưa thành công (${result.reason})`,
    meta: { sent: result.sent, reason: result.sent ? 'ok' : result.reason },
  })

  if (result.sent) {
    return {
      status: 200,
      body: {
        ok: true,
        sent: true,
        ...(result.messageId ? { messageId: result.messageId } : {}),
      },
    }
  }

  return {
    status: 200,
    body: {
      ok: false,
      sent: false,
      reason: result.reason,
    },
  }
}
