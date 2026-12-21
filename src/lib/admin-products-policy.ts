import { slugify } from '@/lib/slug'

export const MAX_PRODUCT_PRICE = 10_000_000_000

const IMMUTABLE_PRODUCT_KEYS = new Set(['id', '_id', 'createdAt', 'updatedAt'])

const ALLOWED_STRING_KEYS = new Set([
  'name',
  'slug',
  'category_id',
  'brand_id',
  'category',
  'brand',
  'description',
])

const ALLOWED_BOOLEAN_KEYS = new Set(['inStock', 'featured', 'bestseller'])

const ALLOWED_ARRAY_STRING_KEYS = new Set(['images', 'features'])

export type ProductUpdateValidationResult =
  | { ok: true; patch: Record<string, unknown> }
  | { ok: false; error: string }

function isValidPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PRODUCT_PRICE
}

export function validateProductUpdatePayload(payload: unknown): ProductUpdateValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Dữ liệu cập nhật sản phẩm không hợp lệ' }
  }

  const record = payload as Record<string, unknown>
  const patch: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(record)) {
    if (IMMUTABLE_PRODUCT_KEYS.has(key) || value === undefined) continue

    if (key === 'price') {
      if (!isValidPrice(value)) {
        return { ok: false, error: `Giá sản phẩm phải là số từ 0 đến ${MAX_PRODUCT_PRICE.toLocaleString('vi-VN')}` }
      }
      patch.price = value
      continue
    }

    if (key === 'salePrice') {
      if (value !== null && !isValidPrice(value)) {
        return { ok: false, error: 'Giá khuyến mãi không hợp lệ' }
      }
      patch.salePrice = value
      continue
    }

    if (ALLOWED_BOOLEAN_KEYS.has(key)) {
      if (typeof value !== 'boolean') {
        return { ok: false, error: `Trường ${key} phải là kiểu boolean` }
      }
      patch[key] = value
      continue
    }

    if (ALLOWED_STRING_KEYS.has(key)) {
      if (typeof value !== 'string') {
        return { ok: false, error: `Trường ${key} phải là chuỗi` }
      }
      if (key === 'name' && !value.trim()) {
        return { ok: false, error: 'Tên sản phẩm không được để trống' }
      }
      patch[key] = key === 'name' || key === 'slug' ? value.trim() : value
      continue
    }

    if (ALLOWED_ARRAY_STRING_KEYS.has(key)) {
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        return { ok: false, error: `Trường ${key} phải là mảng chuỗi` }
      }
      patch[key] = value.slice(0, key === 'images' ? 12 : 30)
      continue
    }

    if (key === 'specifications' || key === 'seo') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ok: false, error: `Trường ${key} không hợp lệ` }
      }
      patch[key] = value
    }
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'Không có trường hợp lệ để cập nhật' }
  }

  return { ok: true, patch }
}

export function resolveProductUpdateSlug(input: {
  bodySlug?: unknown
  bodyName?: unknown
  previousSlug: string
}): string {
  const prev = String(input.previousSlug || '').trim()
  if (typeof input.bodySlug === 'string' && input.bodySlug.trim()) {
    const candidate = slugify(input.bodySlug.trim())
    return candidate || prev
  }
  if (typeof input.bodyName === 'string' && input.bodyName.trim()) {
    const candidate = slugify(input.bodyName.trim())
    return candidate || prev
  }
  return prev
}
