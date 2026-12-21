export const ADMIN_AUDIT_ACTIONS = [
  'auth.login_success',
  'auth.login_failed',
  'auth.login_rate_limited',
  'lead.update',
  'lead.bulk_archive',
  'product.create',
  'product.update',
  'product.delete',
  'post.update',
  'post.archive',
  'post.publish',
  'system.test_zalo',
] as const

export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number]

export type SanitizedContactPhone = {
  digits: string
  normalized: string
  telHref: string | null
  zaloHref: string | null
}

export type AdminLeadFilterItem = {
  id: string
  name: string
  phone: string
  email?: string
  interest?: string
  message?: string
  internalNote?: string
  status?: string
  createdAt?: string
}

export function isLeadSlaOverdue(
  createdAt: unknown,
  status?: string,
  nowMs: number = Date.now(),
  thresholdHours = 2,
): boolean {
  if ((status || 'new') !== 'new') return false
  if (typeof createdAt !== 'string' || !createdAt.trim()) return false
  if (!Number.isFinite(nowMs) || !Number.isFinite(thresholdHours) || thresholdHours <= 0) return false
  const createdMs = Date.parse(createdAt)
  if (!Number.isFinite(createdMs) || createdMs > nowMs) return false
  return nowMs - createdMs > thresholdHours * 3_600_000
}

const EMPTY_PHONE: SanitizedContactPhone = {
  digits: '',
  normalized: '',
  telHref: null,
  zaloHref: null,
}

export function sanitizeContactPhone(raw: unknown): SanitizedContactPhone {
  if (typeof raw !== 'string') return EMPTY_PHONE
  const trimmed = raw.trim()
  if (!trimmed) return EMPTY_PHONE

  const digits = trimmed.replace(/\D+/g, '')
  if (digits.length < 8 || digits.length > 15) return EMPTY_PHONE

  let normalized = digits
  if (digits.startsWith('84') && digits.length >= 10 && digits.length <= 12) {
    normalized = `0${digits.slice(2)}`
  }
  if (normalized.length < 8 || normalized.length > 15) return EMPTY_PHONE

  return {
    digits,
    normalized,
    telHref: `tel:${normalized}`,
    zaloHref: `https://zalo.me/${normalized}`,
  }
}

export function countDuplicateLeadPhones(leads: Array<{ phone?: unknown }>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const lead of leads) {
    const { normalized } = sanitizeContactPhone(lead.phone)
    if (!normalized) continue
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1)
  }
  return counts
}

export function filterAdminLeads<T extends AdminLeadFilterItem>(
  leads: T[],
  options: { status: string; search: string; nowMs?: number; slaThresholdHours?: number },
): T[] {
  const statusFilter = options.status || 'all'
  const needle = options.search.trim().toLocaleLowerCase('vi')
  const digitNeedle = options.search.replace(/\D+/g, '')
  const nowMs = options.nowMs ?? Date.now()
  const slaThresholdHours = options.slaThresholdHours ?? 2

  return leads.filter((lead) => {
    const leadStatus = lead.status || 'new'
    if (statusFilter === 'sla_overdue') {
      if (!isLeadSlaOverdue(lead.createdAt, leadStatus, nowMs, slaThresholdHours)) return false
    } else if (statusFilter !== 'all' && leadStatus !== statusFilter) {
      return false
    }
    if (!needle) return true

    const haystack = [lead.name, lead.phone, lead.email, lead.interest, lead.message, lead.internalNote]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('vi')

    if (haystack.includes(needle)) return true
    if (digitNeedle.length >= 3) {
      const { normalized, digits } = sanitizeContactPhone(lead.phone)
      if (normalized.includes(digitNeedle) || digits.includes(digitNeedle)) return true
    }
    return false
  })
}

function normalizePath(value: string): string {
  const clean = value.split('?')[0].split('#')[0].trim()
  if (!clean) return '/'
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.replace(/\/+$/, '') || '/'
  }
  return clean
}

export function isAdminNavActive(pathname: string, href: string, allHrefs: string[]): boolean {
  const current = normalizePath(pathname)
  const target = normalizePath(href)
  if (target === '/admin') {
    return current === '/admin'
  }

  let bestMatch = ''
  for (const candidate of allHrefs) {
    const norm = normalizePath(candidate)
    if (norm === '/admin') continue
    const matches = current === norm || current.startsWith(`${norm}/`)
    if (matches && norm.length > bestMatch.length) {
      bestMatch = norm
    }
  }
  return bestMatch === target
}

const BREADCRUMB_LABELS: Array<{ prefix: string; label: string; exact?: boolean }> = [
  { prefix: '/admin', label: 'Tổng quan', exact: true },
  { prefix: '/admin/contacts', label: 'Yêu cầu tư vấn' },
  { prefix: '/admin/products', label: 'Sản phẩm' },
  { prefix: '/admin/categories', label: 'Danh mục' },
  { prefix: '/admin/brands', label: 'Thương hiệu' },
  { prefix: '/admin/posts/new', label: 'Viết bài mới', exact: true },
  { prefix: '/admin/posts/', label: 'Chi tiết bài viết' },
  { prefix: '/admin/posts', label: 'Bài viết' },
  { prefix: '/admin/social-posts/new', label: 'Tạo bài Góc Audio', exact: true },
  { prefix: '/admin/social-posts/', label: 'Chi tiết bài Góc Audio' },
  { prefix: '/admin/social-posts', label: 'Góc Audio' },
  { prefix: '/admin/seo/dashboard', label: 'Dashboard chuyển đổi' },
  { prefix: '/admin/seo/strategy', label: 'Keyword & GEO/AIO' },
  { prefix: '/admin/seo/products', label: 'SEO sản phẩm' },
  { prefix: '/admin/seo', label: 'Cấu hình SEO' },
  { prefix: '/admin/assistant', label: 'Audio Assistant' },
  { prefix: '/admin/audit-logs', label: 'Nhật ký hoạt động' },
  { prefix: '/admin/settings', label: 'Cài đặt' },
  { prefix: '/admin/combos', label: 'Combo phối ghép' },
  { prefix: '/admin/cloudinary', label: 'Thư viện Cloudinary' },
  { prefix: '/admin/images', label: 'Hình ảnh' },
  { prefix: '/admin/orders', label: 'Đơn hàng' },
  { prefix: '/admin/homepage', label: 'Trang chủ' },
  { prefix: '/admin/theme', label: 'Giao diện' },
]

export function resolveAdminBreadcrumb(pathname: string): string {
  const current = normalizePath(pathname)
  for (const item of BREADCRUMB_LABELS) {
    if (item.exact ? current === item.prefix : current === item.prefix || current.startsWith(item.prefix)) {
      return item.label
    }
  }
  return 'Quản trị'
}
