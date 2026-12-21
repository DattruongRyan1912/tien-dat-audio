'use client'

import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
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
      setProducts((await productsResponse.json()) as Product[])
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
          <p className="page-subtitle">Quản lý danh mục sản phẩm hiển thị từ MongoDB.</p>
        </div>
        <div className="page-actions">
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

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách sản phẩm...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="state-card">
          <h3>Chưa có sản phẩm nào</h3>
          <p>Nhấn &ldquo;Thêm sản phẩm&rdquo; để tạo mục đầu tiên trong catalog.</p>
          <button type="button" onClick={openCreate} className="btn btn-primary">
            <Plus size={15} aria-hidden="true" />
            <span>Thêm sản phẩm</span>
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Danh mục</th>
                <th>Thương hiệu</th>
                <th className="text-right">Giá tham khảo</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <p className="font-semibold text-[var(--text)]">{product.name}</p>
                    <p className="mono mt-0.5 text-xs text-[var(--muted)]">/{product.slug}</p>
                  </td>
                  <td>{product.category || product.category_id}</td>
                  <td>{product.brand || product.brand_id}</td>
                  <td className="text-right tabular-nums">
                    {product.price ? `${new Intl.NumberFormat('vi-VN').format(product.price)} đ` : 'Liên hệ'}
                  </td>
                  <td>
                    <span className={`badge ${product.inStock ? 'badge-success' : 'badge-warning'}`}>
                      {product.inStock ? 'Đang bán' : 'Tạm ẩn'}
                    </span>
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
              ))}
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
