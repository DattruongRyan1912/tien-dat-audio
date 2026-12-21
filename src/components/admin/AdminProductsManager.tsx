'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Pencil, Plus, RefreshCw, RotateCcw, Save, Search, Trash2, X } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import { buildProductsCsv, filterAdminProducts } from '@/lib/admin-ui-helpers'
import type { Brand, Category, Product } from '@/lib/data'

type FormState = { name: string; category_id: string; brand_id: string; price: string; description: string }
const blank: FormState = { name: '', category_id: '', brand_id: '', price: '', description: '' }

export default function AdminProductsManager() {
  const toast = useAdminToast()
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [brands, setBrands] = useState<Brand[]>([])
  const [form, setForm] = useState(blank)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [brandFilter, setBrandFilter] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all')
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})
  const [inlineBusyId, setInlineBusyId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const [productsResponse, categoriesResponse, brandsResponse] = await Promise.all([
        fetch('/api/admin/products'),
        fetch('/api/admin/categories'),
        fetch('/api/admin/brands'),
      ])
      if (!productsResponse.ok) throw new Error('Không thể tải danh sách sản phẩm.')
      const nextProducts = (await productsResponse.json()) as Product[]
      setProducts(nextProducts)
      const drafts: Record<string, string> = {}
      for (const product of nextProducts) {
        drafts[product.id] = String(product.price ?? 0)
      }
      setPriceDrafts(drafts)
      if (categoriesResponse.ok) setCategories((await categoriesResponse.json()) as Category[])
      if (brandsResponse.ok) setBrands((await brandsResponse.json()) as Brand[])
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải dữ liệu catalog.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filteredProducts = useMemo(
    () =>
      filterAdminProducts(products, {
        search,
        categoryId: categoryFilter,
        brandId: brandFilter,
        stock: stockFilter,
      }),
    [brandFilter, categoryFilter, products, search, stockFilter],
  )

  const hasFilters = Boolean(search || categoryFilter || brandFilter || stockFilter !== 'all')

  function resetFilters() {
    setSearch('')
    setCategoryFilter('')
    setBrandFilter('')
    setStockFilter('all')
  }

  function openCreate() {
    setEditingId(null)
    setForm(blank)
    setErrorMessage('')
    setOpen(true)
  }

  function openEdit(product: Product) {
    setEditingId(product.id)
    setForm({
      name: product.name,
      category_id: product.category_id,
      brand_id: product.brand_id,
      price: String(product.price),
      description: product.description || '',
    })
    setErrorMessage('')
    setOpen(true)
  }

  function closeForm() {
    setOpen(false)
    setEditingId(null)
    setForm(blank)
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setErrorMessage('')
    const isEditing = Boolean(editingId)
    try {
      const response = await fetch(
        isEditing ? `/api/admin/products?id=${encodeURIComponent(editingId as string)}` : '/api/admin/products',
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...form,
            price: Number(form.price),
            ...(isEditing ? {} : { images: [], features: [], specifications: {}, inStock: true }),
          }),
        },
      )
      const data = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(data.error || (isEditing ? 'Không thể cập nhật sản phẩm' : 'Không thể tạo sản phẩm'))
      }
      toast.success(isEditing ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm mới.')
      closeForm()
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu sản phẩm.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  async function saveInlinePrice(product: Product) {
    const raw = (priceDrafts[product.id] ?? '').trim()
    if (!raw) return
    const nextPrice = Number(raw)
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      toast.error('Giá sản phẩm phải là số không âm hợp lệ.')
      return
    }
    setInlineBusyId(product.id)
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price: nextPrice }),
      })
      const data = (await response.json()) as Product & { error?: string }
      if (!response.ok) throw new Error(data.error || 'Không thể cập nhật giá.')
      setProducts((current) => current.map((item) => (item.id === product.id ? { ...item, price: nextPrice } : item)))
      toast.success(`Đã cập nhật giá "${product.name}".`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật giá.')
    } finally {
      setInlineBusyId('')
    }
  }

  async function toggleStock(product: Product) {
    const nextStock = !product.inStock
    setInlineBusyId(product.id)
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inStock: nextStock }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Không thể đổi trạng thái bán.')
      setProducts((current) =>
        current.map((item) => (item.id === product.id ? { ...item, inStock: nextStock } : item)),
      )
      toast.success(`Đã chuyển "${product.name}" sang ${nextStock ? 'Đang bán' : 'Tạm ẩn'}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể đổi trạng thái bán.')
    } finally {
      setInlineBusyId('')
    }
  }

  function exportCsv() {
    const csv = buildProductsCsv(filteredProducts)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const dateStamp = new Date().toISOString().slice(0, 10)
    const link = document.createElement('a')
    link.href = url
    link.download = `tiendataudio-products-${dateStamp}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    toast.success(`Đã xuất ${filteredProducts.length} sản phẩm ra CSV.`)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setErrorMessage('')
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        throw new Error('Không thể xóa sản phẩm.')
      }
      toast.success(`Đã xóa sản phẩm "${deleteTarget.name}".`)
      setDeleteTarget(null)
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể xóa sản phẩm.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sản phẩm</h1>
          <p className="page-subtitle">Quản lý danh mục, sửa nhanh giá &amp; trạng thái bán từ MongoDB.</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredProducts.length === 0}
            className="btn btn-secondary"
          >
            <Download size={15} aria-hidden="true" />
            <span>Xuất CSV</span>
          </button>
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
          <button type="button" onClick={openCreate} className="btn btn-primary">
            <Plus size={15} aria-hidden="true" />
            <span>Thêm sản phẩm</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      {open && (
        <form onSubmit={save} className="form-card mb-6">
          <div className="card-header">
            <div>
              <h2 className="card-title">{editingId ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}</h2>
              <p className="page-subtitle">Nhập thông tin cơ bản trước khi lưu vào catalog.</p>
            </div>
            <button type="button" onClick={closeForm} className="btn-icon" aria-label="Đóng biểu mẫu">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Tên sản phẩm</span>
              <input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className="input"
                placeholder="Ví dụ: Loa JBL Studio 630"
              />
            </label>
            <label className="field">
              <span className="field-label">Giá tham khảo (VNĐ)</span>
              <input
                required
                type="number"
                min="0"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
                className="input tabular-nums"
                placeholder="0 nếu giá liên hệ"
              />
            </label>
            <label className="field">
              <span className="field-label">Danh mục</span>
              <select
                required
                value={form.category_id}
                onChange={(event) => setForm({ ...form, category_id: event.target.value })}
                className="select"
              >
                <option value="">Chọn danh mục</option>
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Thương hiệu</span>
              <select
                required
                value={form.brand_id}
                onChange={(event) => setForm({ ...form, brand_id: event.target.value })}
                className="select"
              >
                <option value="">Chọn thương hiệu</option>
                {brands.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field form-full">
              <span className="field-label">Mô tả ngắn</span>
              <textarea
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="textarea"
                placeholder="Tóm tắt đặc điểm nổi bật hoặc không gian phù hợp"
              />
            </label>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button type="button" onClick={closeForm} className="btn btn-secondary">
              Hủy
            </button>
            <button disabled={saving} type="submit" className="btn btn-primary">
              {saving ? 'Đang lưu...' : editingId ? 'Cập nhật sản phẩm' : 'Lưu vào MongoDB'}
            </button>
          </div>
        </form>
      )}

      <div className="filter-bar">
        <div className="field filter-grow">
          <label htmlFor="products-search" className="field-label">Tìm sản phẩm</label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              id="products-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="input input-with-icon"
              placeholder="Tên, slug, hãng, danh mục..."
            />
          </div>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="products-category-filter" className="field-label">Lọc danh mục</label>
          <select
            id="products-category-filter"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="select"
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="products-brand-filter" className="field-label">Lọc thương hiệu</label>
          <select
            id="products-brand-filter"
            value={brandFilter}
            onChange={(event) => setBrandFilter(event.target.value)}
            className="select"
          >
            <option value="">Tất cả hãng</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="products-stock-filter" className="field-label">Lọc tồn kho</label>
          <select
            id="products-stock-filter"
            value={stockFilter}
            onChange={(event) => setStockFilter(event.target.value as 'all' | 'in_stock' | 'out_of_stock')}
            className="select"
          >
            <option value="all">Tất cả</option>
            <option value="in_stock">Đang bán</option>
            <option value="out_of_stock">Tạm ẩn</option>
          </select>
        </div>
        {hasFilters && (
          <button type="button" onClick={resetFilters} className="btn btn-secondary">
            <RotateCcw size={14} aria-hidden="true" />
            <span>Đặt lại</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách sản phẩm...</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="state-card">
          <h3>{products.length === 0 ? 'Chưa có sản phẩm nào' : 'Không có sản phẩm phù hợp'}</h3>
          <p>
            {products.length === 0
              ? 'Nhấn "Thêm sản phẩm" để tạo mục đầu tiên trong catalog.'
              : 'Thử điều chỉnh từ khóa hoặc đặt lại bộ lọc.'}
          </p>
          {hasFilters ? (
            <button type="button" onClick={resetFilters} className="btn btn-secondary">
              <RotateCcw size={14} aria-hidden="true" />
              <span>Đặt lại</span>
            </button>
          ) : (
            <button type="button" onClick={openCreate} className="btn btn-primary">
              <Plus size={15} aria-hidden="true" />
              <span>Thêm sản phẩm</span>
            </button>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Danh mục</th>
                <th>Thương hiệu</th>
                <th>Giá nhanh (VNĐ)</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => {
                const draft = priceDrafts[product.id] ?? String(product.price ?? 0)
                const isDraftEmpty = draft.trim() === ''
                const busy = inlineBusyId === product.id

                return (
                  <tr key={product.id}>
                    <td>
                      <p className="font-semibold text-[var(--text)]">{product.name}</p>
                      <p className="mono mt-0.5 text-xs text-[var(--muted)]">/{product.slug}</p>
                    </td>
                    <td>{product.category || product.category_id}</td>
                    <td>{product.brand || product.brand_id}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Giá nhanh ${product.name}`}
                          value={draft}
                          disabled={busy}
                          onChange={(event) =>
                            setPriceDrafts((current) => ({ ...current, [product.id]: event.target.value }))
                          }
                          className="input tabular-nums"
                          style={{ width: '132px', minHeight: '32px', padding: '0.25rem 0.55rem' }}
                        />
                        <button
                          type="button"
                          disabled={busy || isDraftEmpty}
                          onClick={() => void saveInlinePrice(product)}
                          className="btn-icon"
                          aria-label={`Lưu giá ${product.name}`}
                        >
                          <Save size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleStock(product)}
                        aria-label={`Chuyển trạng thái ${product.name}`}
                        className={`badge cursor-pointer ${product.inStock ? 'badge-success' : 'badge-warning'}`}
                      >
                        {product.inStock ? 'Đang bán' : 'Tạm ẩn'}
                      </button>
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button
                          type="button"
                          onClick={() => openEdit(product)}
                          className="btn-icon"
                          aria-label={`Sửa ${product.name}`}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(product)}
                          className="btn-icon btn-icon-danger"
                          aria-label={`Xóa ${product.name}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <AdminDialog
        open={Boolean(deleteTarget)}
        title="Xóa sản phẩm?"
        description={
          deleteTarget
            ? `Sản phẩm "${deleteTarget.name}" sẽ bị xóa khỏi catalog. Hành động này không thể hoàn tác.`
            : undefined
        }
        tone="danger"
        confirmLabel="Xóa sản phẩm"
        cancelLabel="Hủy"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
