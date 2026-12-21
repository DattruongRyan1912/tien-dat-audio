import { NextResponse } from 'next/server'
import { getProducts } from '@/lib/catalog'
import { requireAdmin, unauthorizedResponse } from '@/lib/admin-guard'
import { MAX_PRODUCT_PRICE, resolveProductUpdateSlug, validateProductUpdatePayload } from '@/lib/admin-products-policy'
import { createProduct, deleteProduct, getProductSlugById, updateProduct } from '@/lib/admin-repository'
import { recordAdminAuditLog } from '@/lib/audit-log'
import { refreshProductDiscovery } from '@/lib/catalog-publishing'
import { slugify } from '@/lib/slug'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  if (!(await requireAdmin())) return unauthorizedResponse()
  const id = new URL(request.url).searchParams.get('id')
  const data = await getProducts()
  return NextResponse.json(id ? data.find((product) => product.id === id) || null : data)
}

export async function POST(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Dữ liệu sản phẩm không hợp lệ' }, { status: 400 })
    }
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'JSON không hợp lệ' }, { status: 400 })
  }

  const name = String(body.name || '').trim()
  if (!name || !body.category_id || !body.brand_id) {
    return NextResponse.json({ error: 'Tên, danh mục và thương hiệu là bắt buộc' }, { status: 400 })
  }
  const priceValue = Number(body.price)
  if (!Number.isFinite(priceValue) || priceValue < 0 || priceValue > MAX_PRODUCT_PRICE) {
    return NextResponse.json({ error: `Giá sản phẩm phải là số từ 0 đến ${MAX_PRODUCT_PRICE.toLocaleString('vi-VN')}` }, { status: 400 })
  }

  try {
    const data = await createProduct({ ...body, name, price: priceValue, slug: String(body.slug || slugify(name)) })
    await refreshProductDiscovery(data.slug)
    await recordAdminAuditLog({
      actor: session.username,
      action: 'product.create',
      targetType: 'product',
      targetId: data.id,
      summary: `Thêm sản phẩm ${data.name}`,
      meta: { price: data.price, inStock: data.inStock },
    })
    return NextResponse.json(data, { status: 201 })
  } catch (error) {
    console.error('[admin/products POST]', error)
    return NextResponse.json({ error: 'Không thể tạo sản phẩm. Hãy kiểm tra MongoDB.' }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()

  const id = new URL(request.url).searchParams.get('id')?.trim()
  if (!id) return NextResponse.json({ error: 'Thiếu product id' }, { status: 400 })

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON không hợp lệ' }, { status: 400 })
  }

  const validation = validateProductUpdatePayload(rawBody)
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 })
  }

  try {
    const previousSlug = await getProductSlugById(id)
    const nextSlug = resolveProductUpdateSlug({
      bodySlug: validation.patch.slug,
      bodyName: validation.patch.name,
      previousSlug,
    })
    const data = await updateProduct(id, { ...validation.patch, slug: nextSlug })
    if (!data) return NextResponse.json({ error: 'Không tìm thấy sản phẩm' }, { status: 404 })
    await refreshProductDiscovery(data.slug, previousSlug)
    await recordAdminAuditLog({
      actor: session.username,
      action: 'product.update',
      targetType: 'product',
      targetId: data.id,
      summary: `Cập nhật sản phẩm ${data.name}`,
      meta: { price: data.price, inStock: data.inStock },
    })
    return NextResponse.json(data)
  } catch (error) {
    console.error('[admin/products PUT]', error)
    return NextResponse.json({ error: 'Không thể cập nhật sản phẩm' }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Thiếu product id' }, { status: 400 })
    const previousSlug = await getProductSlugById(id)
    if (!(await deleteProduct(id))) return NextResponse.json({ error: 'Không tìm thấy sản phẩm' }, { status: 404 })
    await refreshProductDiscovery(previousSlug)
    await recordAdminAuditLog({
      actor: session.username,
      action: 'product.delete',
      targetType: 'product',
      targetId: id,
      summary: `Xóa sản phẩm ${previousSlug || id}`,
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[admin/products DELETE]', error)
    return NextResponse.json({ error: 'Không thể xóa sản phẩm' }, { status: 503 })
  }
}
