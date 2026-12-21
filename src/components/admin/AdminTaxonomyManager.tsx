'use client'

import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'

type RecordItem = {
  id: string
  name: string
  slug: string
  description?: string
  image?: string
  logo?: string
  logoDark?: string
  logoLight?: string
  country?: string
  website?: string
  featured?: boolean
  sortOrder?: number
}

export default function AdminTaxonomyManager({ kind }: { kind: 'categories' | 'brands' }) {
  const toast = useAdminToast()
  const [items, setItems] = useState<RecordItem[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [logo, setLogo] = useState('')
  const [logoDark, setLogoDark] = useState('')
  const [logoLight, setLogoLight] = useState('')
  const [editingItem, setEditingItem] = useState<RecordItem | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<RecordItem | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const label = kind === 'categories' ? 'Danh mục' : 'Thương hiệu'

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await fetch(`/api/admin/${kind}`)
      if (!response.ok) throw new Error(`Không thể tải danh sách ${label.toLowerCase()}.`)
      setItems((await response.json()) as RecordItem[])
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : `Không thể tải ${label.toLowerCase()}.`)
    } finally {
      setLoading(false)
    }
  }, [kind, label])

  useEffect(() => {
    void load()
  }, [load])

  function resetForm() {
    setEditingId(null)
    setEditingItem(null)
    setName('')
    setDescription('')
    setLogo('')
    setLogoDark('')
    setLogoLight('')
  }

  function startEdit(item: RecordItem) {
    setEditingId(item.id)
    setEditingItem(item)
    setName(item.name)
    setDescription(item.description || '')
    setLogo(item.logo || '')
    setLogoDark(item.logoDark || '')
    setLogoLight(item.logoLight || '')
    setErrorMessage('')
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setErrorMessage('')
    const isEditing = Boolean(editingId)
    try {
      const response = await fetch(`/api/admin/${kind}`, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          ...(kind === 'brands'
            ? {
                logo,
                logoDark,
                logoLight,
                ...(editingItem?.country ? { country: editingItem.country } : {}),
                ...(editingItem?.website ? { website: editingItem.website } : {}),
                ...(editingItem?.featured !== undefined ? { featured: editingItem.featured } : {}),
                ...(editingItem?.sortOrder !== undefined ? { sortOrder: editingItem.sortOrder } : {}),
              }
            : {}),
          ...(editingId ? { id: editingId } : {}),
        }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Không thể lưu dữ liệu.')
      toast.success(isEditing ? `Đã cập nhật ${label.toLowerCase()}.` : `Đã thêm ${label.toLowerCase()}.`)
      resetForm()
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu dữ liệu.'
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
      const response = await fetch(`/api/admin/${kind}?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      })
      if (!response.ok) throw new Error(`Không thể xóa ${label.toLowerCase()}.`)
      toast.success(`Đã xóa ${label.toLowerCase()} "${deleteTarget.name}".`)
      if (editingId === deleteTarget.id) resetForm()
      setDeleteTarget(null)
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : `Không thể xóa ${label.toLowerCase()}.`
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
          <h1 className="page-title">{label}</h1>
          <p className="page-subtitle">Quản lý {label.toLowerCase()} sản phẩm trong MongoDB.</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      <form onSubmit={save} className="form-card mb-6">
        <div className="card-header">
          <h2 className="card-title">
            {editingId ? `Chỉnh sửa ${label.toLowerCase()}` : `Thêm ${label.toLowerCase()} mới`}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="btn btn-secondary btn-sm">
              <X size={14} aria-hidden="true" />
              <span>Hủy sửa</span>
            </button>
          )}
        </div>
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Tên {label.toLowerCase()}</span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="input"
              placeholder={`Nhập tên ${label.toLowerCase()}`}
            />
          </label>
          <label className="field">
            <span className="field-label">Mô tả ngắn</span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="input"
              placeholder="Mô tả hiển thị trên catalog"
            />
          </label>
          {kind === 'brands' && (
            <>
              <label className="field">
                <span className="field-label">Logo mặc định (URL)</span>
                <input
                  value={logo}
                  onChange={(event) => setLogo(event.target.value)}
                  className="input mono"
                  placeholder="https://..."
                />
              </label>
              <label className="field">
                <span className="field-label">Logo nền tối (URL)</span>
                <input
                  value={logoDark}
                  onChange={(event) => setLogoDark(event.target.value)}
                  className="input mono"
                  placeholder="https://..."
                />
              </label>
              <label className="field">
                <span className="field-label">Logo nền sáng (URL)</span>
                <input
                  value={logoLight}
                  onChange={(event) => setLogoLight(event.target.value)}
                  className="input mono"
                  placeholder="https://..."
                />
              </label>
            </>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <button disabled={saving} type="submit" className="btn btn-primary">
            {editingId ? <Pencil size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
            <span>{saving ? 'Đang lưu...' : editingId ? 'Cập nhật' : `Thêm ${label.toLowerCase()}`}</span>
          </button>
        </div>
      </form>

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách {label.toLowerCase()}...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="state-card">
          <h3>Chưa có {label.toLowerCase()} nào</h3>
          <p>Dùng biểu mẫu phía trên để tạo bản ghi đầu tiên.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Slug</th>
                <th>Mô tả</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="font-semibold text-[var(--text)]">{item.name}</td>
                  <td className="mono text-xs text-[var(--muted)]">/{item.slug}</td>
                  <td className="text-[var(--muted)]">{item.description || '—'}</td>
                  <td className="text-right">
                    <div className="row-actions">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="btn-icon"
                        aria-label={`Sửa ${item.name}`}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="btn-icon btn-icon-danger"
                        aria-label={`Xóa ${item.name}`}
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
        title={`Xóa ${label.toLowerCase()}?`}
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa "${deleteTarget.name}"? Hành động này không thể hoàn tác.`
            : undefined
        }
        tone="danger"
        confirmLabel={`Xóa ${label.toLowerCase()}`}
        cancelLabel="Hủy"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
