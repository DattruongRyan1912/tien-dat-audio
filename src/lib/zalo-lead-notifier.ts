import { defaultSiteUrl } from '@/lib/seo'

export const ZALO_BOT_TOKEN_PATTERN = /^[0-9]{4,32}:[A-Za-z0-9_-]{10,160}$/
export const ZALO_BOT_CHAT_ID_PATTERN = /^-?[A-Za-z0-9][A-Za-z0-9._-]{0,126}$/
export const MAX_ZALO_TEXT_LENGTH = 2000
const DEFAULT_TIMEOUT_MS = 5000
const ZALO_BOT_API_ORIGIN = 'https://bot-api.zaloplatforms.com'

export interface LeadNotificationPayload {
  id: string
  name: string
  phone: string
  email?: string
  interest?: string
  budget?: string
  message?: string
  source?: string
  createdAt?: string
  attribution?: {
    landingPath?: string
  }
}

export interface ZaloLogger {
  warn: (...args: unknown[]) => void
  error: (...args: unknown[]) => void
}

export type ZaloNotifyResult =
  | { sent: true; messageId?: string }
  | { sent: false; skipped: true; reason: 'not_configured' | 'invalid_config' }
  | { sent: false; skipped: false; reason: 'http_error' | 'api_error' | 'invalid_response' | 'timeout' | 'network_error'; status?: number; errorCode?: number }

export interface NotifyZaloOptions {
  isDuplicatePhone?: boolean
  token?: string
  chatId?: string
  siteUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
  logger?: ZaloLogger
}

function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
}

function cleanSingleLine(value: unknown, maxLen = 200): string {
  const cleaned = stripControlChars(String(value ?? ''))
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
  return truncateSurrogateSafe(cleaned, maxLen)
}

function cleanMultiLine(value: unknown, maxLen = MAX_ZALO_TEXT_LENGTH): string {
  const cleaned = stripControlChars(String(value ?? ''))
    .replace(/\r\n?/g, '\n')
    .trim()
  return truncateSurrogateSafe(cleaned, maxLen)
}

function resolveSafeSiteUrl(candidate?: string): string {
  const raw = String(candidate || process.env.NEXT_PUBLIC_SITE_URL || defaultSiteUrl).trim()
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return defaultSiteUrl
    return parsed.origin
  } catch {
    return defaultSiteUrl
  }
}

function formatTimestampVi(iso?: string): string {
  const date = iso ? new Date(iso) : new Date()
  if (!Number.isFinite(date.getTime())) return 'Không rõ'
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function truncateSurrogateSafe(value: string, maxUnits: number): string {
  if (maxUnits <= 0) return ''
  if (value.length <= maxUnits) return value
  const sliced = value.slice(0, maxUnits)
  return /[\uD800-\uDBFF]$/.test(sliced) ? sliced.slice(0, -1) : sliced
}

export function validateZaloBotToken(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  if (/[\r\n]/.test(raw)) return ''
  const trimmed = raw.trim()
  return ZALO_BOT_TOKEN_PATTERN.test(trimmed) ? trimmed : ''
}

export function validateZaloChatId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  if (/[\r\n]/.test(raw)) return ''
  const trimmed = raw.trim()
  return ZALO_BOT_CHAT_ID_PATTERN.test(trimmed) ? trimmed : ''
}

export function formatLeadNotificationMessage(
  lead: LeadNotificationPayload,
  options: { isDuplicatePhone?: boolean; siteUrl?: string } = {},
): string {
  const siteOrigin = resolveSafeSiteUrl(options.siteUrl)
  const name = cleanSingleLine(lead.name, 100) || 'Khách hàng'
  const phone = cleanSingleLine(lead.phone, 30).replace(/[\s.\-()]+/g, '')
  const email = cleanSingleLine(lead.email, 160)
  const interest = cleanSingleLine(lead.interest, 120)
  const budget = cleanSingleLine(lead.budget, 80)
  const source = cleanSingleLine(lead.source, 80) || 'website'
  const landingPath = cleanSingleLine(lead.attribution?.landingPath, 200)
  const message = cleanMultiLine(lead.message, MAX_ZALO_TEXT_LENGTH)

  const headerLines = [
    'YÊU CẦU TƯ VẤN MỚI — Tiến Đạt Audio',
    ...(options.isDuplicatePhone ? ['[CẢNH BÁO] Trùng SĐT đã gửi trong 7 ngày qua'] : []),
    `Thời gian: ${formatTimestampVi(lead.createdAt)}`,
    `Khách hàng: ${name}`,
    `SĐT: ${phone}`,
    `Gọi ngay: tel:${phone}`,
    `Nhắn Zalo: https://zalo.me/${phone}`,
    ...(email ? [`Email: ${email}`] : []),
    ...(interest ? [`Quan tâm: ${interest}`] : []),
    ...(budget ? [`Ngân sách: ${budget}`] : []),
    `Nguồn: ${source}${landingPath ? ` (${landingPath})` : ''}`,
  ]

  const footer = `\n---\nQuản lý: ${siteOrigin}/admin/contacts`
  const head = headerLines.join('\n')
  if (!message) {
    return truncateSurrogateSafe(`${head}${footer}`, MAX_ZALO_TEXT_LENGTH)
  }

  const prefix = `${head}\nNội dung: `
  const availableForMessage = MAX_ZALO_TEXT_LENGTH - prefix.length - footer.length
  if (availableForMessage <= 4) {
    return truncateSurrogateSafe(`${head}${footer}`, MAX_ZALO_TEXT_LENGTH)
  }

  const body = message.length > availableForMessage
    ? `${truncateSurrogateSafe(message, availableForMessage - 3)}...`
    : message

  return `${prefix}${body}${footer}`
}

export async function notifyNewLeadViaZalo(
  lead: LeadNotificationPayload,
  options: NotifyZaloOptions = {},
): Promise<ZaloNotifyResult> {
  const rawToken = options.token !== undefined ? options.token : (process.env.ZALO_BOT_TOKEN ?? '')
  const rawChatId = options.chatId !== undefined ? options.chatId : (process.env.ZALO_BOT_CHAT_ID ?? '')
  const logger = options.logger ?? console

  const hasAnyToken = rawToken.trim().length > 0
  const hasAnyChatId = rawChatId.trim().length > 0

  if (!hasAnyToken && !hasAnyChatId) {
    return { sent: false, skipped: true, reason: 'not_configured' }
  }

  const token = validateZaloBotToken(rawToken)
  const chatId = validateZaloChatId(rawChatId)
  if (!token || !chatId) {
    logger.warn('[zalo-notify] Skipped notification due to invalid or incomplete configuration.')
    return { sent: false, skipped: true, reason: 'invalid_config' }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const text = formatLeadNotificationMessage(lead, {
    isDuplicatePhone: options.isDuplicatePhone,
    siteUrl: options.siteUrl,
  })

  try {
    const endpoint = `${ZALO_BOT_API_ORIGIN}/bot${token}/sendMessage`
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!response.ok) {
      logger.error(`[zalo-notify] Upstream HTTP error status=${response.status}`)
      return { sent: false, skipped: false, reason: 'http_error', status: response.status }
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      logger.error('[zalo-notify] Upstream returned non-JSON response')
      return { sent: false, skipped: false, reason: 'invalid_response', status: response.status }
    }

    const record = data && typeof data === 'object' ? data as Record<string, unknown> : {}
    if (record.ok !== true) {
      const errorCode = typeof record.error_code === 'number' ? record.error_code : undefined
      logger.error(`[zalo-notify] Upstream API error code=${errorCode ?? 'unknown'}`)
      return {
        sent: false,
        skipped: false,
        reason: 'api_error',
        status: response.status,
        ...(errorCode !== undefined ? { errorCode } : {}),
      }
    }

    const resultObj = record.result && typeof record.result === 'object' ? record.result as Record<string, unknown> : {}
    const messageId = typeof resultObj.message_id === 'string' ? resultObj.message_id : undefined
    return messageId ? { sent: true, messageId } : { sent: true }
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    if (isTimeout) {
      logger.error('[zalo-notify] Request timed out')
      return { sent: false, skipped: false, reason: 'timeout' }
    }
    logger.error('[zalo-notify] Network failure while delivering notification')
    return { sent: false, skipped: false, reason: 'network_error' }
  }
}
