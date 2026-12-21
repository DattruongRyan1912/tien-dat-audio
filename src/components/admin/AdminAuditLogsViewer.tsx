'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { ADMIN_AUDIT_ACTIONS } from '@/lib/admin-ui-helpers'
import type { AuditLogEntry } from '@/lib/audit-log'

const ACTION_LABELS: Record<string, string> = {
  'auth.login_success': 'Đăng nhập thành công',
  'auth.login_failed': 'Đăng nhập thất bại',
  'auth.login_rate_limited': 'Tạm khóa đăng nhập',
  'lead.update': 'Cập nhật lead',
  'lead.bulk_archive': 'Lưu trữ hàng loạt lead',
  'product.create': 'Thêm sản phẩm',
  'product.update': 'Cập nhật sản phẩm',
  'product.delete': 'Xóa sản phẩm',
  'post.update': 'Cập nhật bài viết',
  'post.archive': 'Lưu trữ bài viết',
  'post.publish': 'Xuất bản bài viết',
  'system.test_zalo': 'Kiểm tra Zalo Bot',
}

function actionBadgeClass(action: string): string {
  if (action === 'auth.login_rate_limited' || action === 'product.delete' || action === 'post.archive') {
    return 'badge-danger'
  }
  if (action === 'auth.login_failed') return 'badge-warning'
  if (action === 'auth.login_success' || action === 'post.publish' || action === 'product.create') {
    return 'badge-success'
  }
  return 'badge-accent'
}

export default function AdminAuditLogsViewer() {
  const [items, setItems] = useState<AuditLogEntry[]>([])
  const [actionFilter, setActionFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const params = new URLSearchParams({ limit: '100' })
      if (actionFilter) params.set('action', actionFilter)
      const response = await fetch(`/api/admin/audit-logs?${params.toString()}`, { cache: 'no-store' })
      if (!response.ok) {
        throw new Error('Không thể tải nhật ký hoạt động.')
      }
      const result = (await response.json()) as { data?: AuditLogEntry[] }
      setItems(Array.isArray(result.data) ? result.data : [])
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải nhật ký hoạt động.')
    } finally {
      setLoading(false)
    }
  }, [actionFilter])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhật ký hoạt động</h1>
          <p className="page-subtitle">
            Ghi nhận thao tác quan trọng trong trang quản trị (đã che thông tin nhạy cảm &amp; PII).
          </p>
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

      <div className="filter-bar">
        <div className="field filter-fixed">
          <label htmlFor="audit-action-filter" className="field-label">
            Lọc loại thao tác
          </label>
          <select
            id="audit-action-filter"
            value={actionFilter}
            onChange={(event) => setActionFilter(event.target.value)}
            className="select"
          >
            <option value="">Tất cả thao tác</option>
            {ADMIN_AUDIT_ACTIONS.map((act) => (
              <option key={act} value={act}>
                {ACTION_LABELS[act] || act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="state-card">
          <p>Đang tải nhật ký hoạt động...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="state-card">
          <h3>Chưa có bản ghi phù hợp</h3>
          <p>Các thao tác đăng nhập, sửa sản phẩm, cập nhật lead và xuất bản bài viết sẽ được ghi nhận tại đây.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th>Hành động</th>
                <th>Đối tượng</th>
                <th>Tóm tắt</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id || `${item.createdAt}-${idx}`}>
                  <td className="whitespace-nowrap text-xs tabular-nums text-[var(--muted)]">
                    {item.createdAt
                      ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' }).format(
                          new Date(item.createdAt),
                        )
                      : '—'}
                  </td>
                  <td className="mono text-xs font-semibold text-[var(--text)]">{item.actor}</td>
                  <td>
                    <span className={`badge ${actionBadgeClass(item.action)}`}>
                      {ACTION_LABELS[item.action] || item.action}
                    </span>
                  </td>
                  <td>
                    <span className="text-xs font-medium text-[var(--text)]">{item.targetType}</span>
                    {item.targetId && <p className="mono text-xs text-[var(--muted)]">{item.targetId}</p>}
                  </td>
                  <td className="max-w-md text-xs leading-5 text-[var(--text-secondary)]">{item.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
