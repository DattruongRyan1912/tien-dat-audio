import { ADMIN_AUDIT_ACTIONS, type AdminAuditAction } from '@/lib/admin-ui-helpers'
import { getDb, hasMongoConfig } from '@/lib/mongodb'

export { ADMIN_AUDIT_ACTIONS, type AdminAuditAction }

export type AuditMetaPrimitive = string | number | boolean

export interface AuditLogInput {
  actor: string
  action: AdminAuditAction
  targetType: string
  targetId?: string
  summary: string
  meta?: Record<string, unknown>
}

export interface AuditLogEntry {
  id?: string
  actor: string
  action: AdminAuditAction
  targetType: string
  targetId?: string
  summary: string
  meta?: Record<string, AuditMetaPrimitive>
  createdAt: string
}

const FORBIDDEN_KEY_SUBSTRINGS = [
  'password',
  'token',
  'secret',
  'cookie',
  'chatid',
  'mongodburi',
  'phone',
  'email',
  'internalnote',
  'body',
  'authorization',
  'credential',
  'apikey',
  'session',
]

const MAX_META_KEYS = 12
const MAX_META_STRING_LEN = 120
const MAX_SUMMARY_LEN = 240

let auditIndexPromise: Promise<unknown> | null = null

async function ensureAuditIndexes() {
  if (!hasMongoConfig()) return
  if (!auditIndexPromise) {
    auditIndexPromise = getDb()
      .then((db) => db.collection('admin_audit_logs').createIndex({ createdAt: -1 }, { name: 'admin_audit_created_desc' }))
      .catch((error) => {
        auditIndexPromise = null
        console.error('[audit-log] index creation skipped:', error instanceof Error ? error.name : 'unknown_error')
      })
  }
  return auditIndexPromise
}

export function scrubAuditText(raw: unknown, maxLen: number, options: { redactPhones?: boolean } = {}): string {
  const redactPhones = options.redactPhones ?? true
  let cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[REDACTED_URI]')
    .replace(/bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b\d{4,32}:[A-Za-z0-9_-]{10,160}\b/g, '[REDACTED_TOKEN]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
  if (redactPhones) {
    cleaned = cleaned
      .replace(/(?:^|(?<=[^\w]))(?:\+?84|0)(?:[\s.\-()]?\d){8,10}(?=$|[^\w])/g, '[REDACTED_PHONE]')
      .replace(/(?:^|(?<=[^\w]))\+[1-9](?:[\s.\-()]?\d){7,13}(?=$|[^\w])/g, '[REDACTED_PHONE]')
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim()
  return cleaned.length > maxLen ? `${cleaned.slice(0, Math.max(0, maxLen - 3))}...` : cleaned
}

export function sanitizeAuditMeta(meta?: Record<string, unknown>): Record<string, AuditMetaPrimitive> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {}
  const out: Record<string, AuditMetaPrimitive> = {}
  let count = 0

  for (const [key, value] of Object.entries(meta)) {
    if (count >= MAX_META_KEYS) break
    const normalizedKey = key.toLowerCase().replace(/[_-]+/g, '')
    if (FORBIDDEN_KEY_SUBSTRINGS.some((sub) => normalizedKey.includes(sub))) continue
    if (typeof value === 'string') {
      out[key] = scrubAuditText(value, MAX_META_STRING_LEN)
      count += 1
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = value
      count += 1
    } else if (typeof value === 'boolean') {
      out[key] = value
      count += 1
    }
  }
  return out
}

export function buildAuditLogEntry(input: AuditLogInput): AuditLogEntry {
  const safeMeta = sanitizeAuditMeta(input.meta)
  return {
    actor: scrubAuditText(input.actor || 'system', 80) || 'system',
    action: input.action,
    targetType: scrubAuditText(input.targetType || 'system', 40) || 'system',
    ...(input.targetId ? { targetId: scrubAuditText(input.targetId, 80, { redactPhones: false }) } : {}),
    summary: scrubAuditText(input.summary, MAX_SUMMARY_LEN),
    ...(Object.keys(safeMeta).length > 0 ? { meta: safeMeta } : {}),
    createdAt: new Date().toISOString(),
  }
}

export async function recordAdminAuditLog(
  input: AuditLogInput,
  deps: {
    hasMongo?: () => boolean
    insertEntry?: (entry: AuditLogEntry) => Promise<void>
  } = {},
): Promise<boolean> {
  const hasMongo = deps.hasMongo ?? hasMongoConfig
  if (!hasMongo()) return false

  try {
    const entry = buildAuditLogEntry(input)
    if (deps.insertEntry) {
      await deps.insertEntry(entry)
    } else {
      await ensureAuditIndexes()
      const db = await getDb()
      await db.collection('admin_audit_logs').insertOne(entry)
    }
    return true
  } catch (error) {
    console.error('[audit-log] skipped write:', error instanceof Error ? error.name : 'unknown_error')
    return false
  }
}

export type AuditLogQueryParseResult =
  | { ok: true; limit: number; action?: AdminAuditAction }
  | { ok: false; error: string }

export function parseAuditLogQuery(searchParams: URLSearchParams): AuditLogQueryParseResult {
  const rawLimit = searchParams.get('limit')
  let limit = 50
  if (rawLimit !== null && rawLimit.trim() !== '') {
    const parsed = Number(rawLimit)
    if (Number.isFinite(parsed)) {
      limit = Math.min(200, Math.max(1, Math.trunc(parsed)))
    }
  }

  const rawAction = searchParams.get('action')?.trim()
  if (rawAction) {
    if (!ADMIN_AUDIT_ACTIONS.includes(rawAction as AdminAuditAction)) {
      return { ok: false, error: 'Bộ lọc thao tác không hợp lệ' }
    }
    return { ok: true, limit, action: rawAction as AdminAuditAction }
  }
  return { ok: true, limit, action: undefined }
}

export async function listAdminAuditLogs(options: { limit?: number; action?: AdminAuditAction } = {}): Promise<AuditLogEntry[]> {
  if (!hasMongoConfig()) return []
  const limit = Math.min(200, Math.max(1, Math.trunc(options.limit ?? 50)))
  const db = await getDb()
  const filter: Record<string, unknown> = {}
  if (options.action) filter.action = options.action
  const rows = await db
    .collection('admin_audit_logs')
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray()
  return rows.map((row) => ({
    id: String(row._id),
    actor: String(row.actor || ''),
    action: String(row.action || '') as AdminAuditAction,
    targetType: String(row.targetType || ''),
    ...(row.targetId ? { targetId: String(row.targetId) } : {}),
    summary: String(row.summary || ''),
    ...(row.meta && typeof row.meta === 'object' ? { meta: row.meta as Record<string, AuditMetaPrimitive> } : {}),
    createdAt: String(row.createdAt || ''),
  }))
}
