export const ALLOWED_LEAD_STATUSES = ['new', 'contacted', 'qualified', 'closed', 'archived'] as const
export type LeadStatus = (typeof ALLOWED_LEAD_STATUSES)[number]

export const MAX_INTERNAL_NOTE_LENGTH = 1000
export const MAX_BULK_ARCHIVE_IDS = 50
const OBJECT_ID_HEX_RE = /^[a-f0-9]{24}$/i

export type LeadUpdateValidationResult =
  | { ok: true; id: string; status?: LeadStatus; internalNote?: string }
  | { ok: false; error: string }

export type BulkArchiveValidationResult =
  | { ok: true; ids: string[]; status: 'archived' }
  | { ok: false; error: string }

export function isValidObjectIdHex(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID_HEX_RE.test(value.trim())
}

export function validateLeadUpdatePayload(payload: unknown): LeadUpdateValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Dữ liệu cập nhật không hợp lệ' }
  }
  const record = payload as Record<string, unknown>
  const rawId = typeof record.id === 'string' ? record.id.trim() : ''
  if (!isValidObjectIdHex(rawId)) {
    return { ok: false, error: 'Mã liên hệ không hợp lệ' }
  }

  const hasStatus = 'status' in record && record.status !== undefined
  const hasNote = 'internalNote' in record && record.internalNote !== undefined
  if (!hasStatus && !hasNote) {
    return { ok: false, error: 'Cần cung cấp trạng thái hoặc ghi chú nội bộ' }
  }

  let status: LeadStatus | undefined
  if (hasStatus) {
    const candidate = String(record.status)
    if (!ALLOWED_LEAD_STATUSES.includes(candidate as LeadStatus)) {
      return { ok: false, error: 'Dữ liệu trạng thái không hợp lệ' }
    }
    status = candidate as LeadStatus
  }

  let internalNote: string | undefined
  if (hasNote) {
    if (typeof record.internalNote !== 'string') {
      return { ok: false, error: 'Ghi chú nội bộ phải là văn bản' }
    }
    const trimmed = record.internalNote.trim()
    if (trimmed.length > MAX_INTERNAL_NOTE_LENGTH) {
      return { ok: false, error: `Ghi chú nội bộ tối đa ${MAX_INTERNAL_NOTE_LENGTH} ký tự` }
    }
    internalNote = trimmed
  }

  return {
    ok: true,
    id: rawId,
    ...(status !== undefined ? { status } : {}),
    ...(internalNote !== undefined ? { internalNote } : {}),
  }
}

export function validateBulkArchiveLeadsPayload(payload: unknown): BulkArchiveValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Dữ liệu yêu cầu không hợp lệ' }
  }
  const record = payload as Record<string, unknown>
  if (record.status !== 'archived') {
    return { ok: false, error: 'Chỉ hỗ trợ thao tác hàng loạt sang trạng thái lưu trữ' }
  }
  if (!Array.isArray(record.ids) || record.ids.length === 0) {
    return { ok: false, error: 'Vui lòng chọn ít nhất một yêu cầu tư vấn' }
  }
  if (record.ids.length > MAX_BULK_ARCHIVE_IDS) {
    return { ok: false, error: `Chỉ hỗ trợ lưu trữ tối đa ${MAX_BULK_ARCHIVE_IDS} yêu cầu mỗi lần` }
  }

  const deduped: string[] = []
  const seen = new Set<string>()
  for (const raw of record.ids) {
    if (!isValidObjectIdHex(raw)) {
      return { ok: false, error: 'Danh sách chứa mã liên hệ không hợp lệ' }
    }
    const id = raw.trim().toLowerCase()
    if (!seen.has(id)) {
      seen.add(id)
      deduped.push(id)
    }
  }

  return { ok: true, ids: deduped, status: 'archived' }
}
