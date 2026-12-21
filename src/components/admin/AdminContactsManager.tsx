'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, ExternalLink, Eye, Phone, RefreshCw, RotateCcw, Save, Search } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import {
  countDuplicateLeadPhones,
  filterAdminLeads,
  isLeadSlaOverdue,
  sanitizeContactPhone,
} from '@/lib/admin-ui-helpers'

type Lead = {
  id: string
  name: string
  phone: string
  email?: string
  interest?: string
  budget?: string
  message?: string
  internalNote?: string
  status?: string
  createdAt: string
  source?: string
  attribution?: {
    articleId?: string
    productId?: string
    utm?: { campaign?: string }
  }
}

const STATUSES = [
  { value: 'new', label: 'Mới', badgeClass: 'badge-accent' },
  { value: 'contacted', label: 'Đã liên hệ', badgeClass: 'badge-warning' },
  { value: 'qualified', label: 'Tiềm năng', badgeClass: 'badge-success' },
  { value: 'closed', label: 'Đã chốt', badgeClass: 'badge-success' },
  { value: 'archived', label: 'Lưu trữ', badgeClass: '' },
] as const

function statusMeta(value?: string) {
  return STATUSES.find((item) => item.value === (value || 'new')) ?? STATUSES[0]
}

export default function AdminContactsManager() {
  const toast = useAdminToast()
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [updatingId, setUpdatingId] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmBulkArchive, setConfirmBulkArchive] = useState(false)
  const [bulkArchiving, setBulkArchiving] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/contacts')
      if (!response.ok) {
        throw new Error('MongoDB chưa sẵn sàng hoặc phiên đăng nhập đã hết hạn.')
      }
      const data = (await response.json()) as { data?: Lead[] }
      setLeads(Array.isArray(data.data) ? data.data : [])
      setNowMs(Date.now())
      setSelectedIds([])
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải danh sách yêu cầu tư vấn.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const duplicateCounts = useMemo(() => countDuplicateLeadPhones(leads), [leads])
  const filteredLeads = useMemo(
    () => filterAdminLeads(leads, { status: statusFilter, search, nowMs }),
    [leads, nowMs, search, statusFilter],
  )

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: leads.length, sla_overdue: 0 }
    for (const st of STATUSES) {
      counts[st.value] = 0
    }
    for (const lead of leads) {
      const key = lead.status || 'new'
      counts[key] = (counts[key] ?? 0) + 1
      if (isLeadSlaOverdue(lead.createdAt, key, nowMs)) {
        counts.sla_overdue += 1
      }
    }
    return counts
  }, [leads, nowMs])

  const visibleIds = useMemo(() => filteredLeads.map((lead) => lead.id), [filteredLeads])
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds])
  const visibleSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet],
  )
  const bulkOverLimit = visibleSelectedIds.length > 50
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))

  function toggleRow(id: string) {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((current) => current.filter((id) => !visibleIds.includes(id)))
    } else {
      setSelectedIds((current) => Array.from(new Set([...current, ...visibleIds])))
    }
  }

  function openDetail(lead: Lead) {
    setSelectedLead(lead)
    setNoteDraft(lead.internalNote || '')
  }

  async function updateStatus(id: string, status: string) {
    setUpdatingId(id)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/contacts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      })
      if (!response.ok) {
        throw new Error('Không thể cập nhật trạng thái yêu cầu.')
      }
      setLeads((current) => current.map((item) => (item.id === id ? { ...item, status } : item)))
      setSelectedLead((current) => (current && current.id === id ? { ...current, status } : current))
      toast.success(`Đã chuyển trạng thái sang "${statusMeta(status).label}".`)
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể cập nhật trạng thái.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setUpdatingId('')
    }
  }

  async function saveInternalNote() {
    if (!selectedLead) return
    setSavingNote(true)
    setErrorMessage('')
    try {
      const trimmed = noteDraft.trim()
      const response = await fetch('/api/admin/contacts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedLead.id, internalNote: trimmed }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(data.error || 'Không thể lưu ghi chú nội bộ.')
      }
      setLeads((current) =>
        current.map((item) => (item.id === selectedLead.id ? { ...item, internalNote: trimmed } : item)),
      )
      setSelectedLead((current) => (current ? { ...current, internalNote: trimmed } : current))
      setNoteDraft(trimmed)
      toast.success('Đã lưu ghi chú chăm sóc nội bộ.')
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu ghi chú nội bộ.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setSavingNote(false)
    }
  }

  async function handleBulkArchive() {
    if (visibleSelectedIds.length === 0 || visibleSelectedIds.length > 50) return
    setBulkArchiving(true)
    setErrorMessage('')
    try {
      const targetIds = [...visibleSelectedIds]
      const response = await fetch('/api/admin/contacts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: targetIds, status: 'archived' }),
      })
      const data = (await response.json()) as { modifiedCount?: number; error?: string }
      if (!response.ok) {
        throw new Error(data.error || 'Không thể lưu trữ hàng loạt yêu cầu.')
      }
      const archivedSet = new Set(targetIds)
      setLeads((current) =>
        current.map((item) => (archivedSet.has(item.id) ? { ...item, status: 'archived' } : item)),
      )
      setSelectedLead((current) => (current && archivedSet.has(current.id) ? { ...current, status: 'archived' } : current))
      setSelectedIds((current) => current.filter((id) => !archivedSet.has(id)))
      setConfirmBulkArchive(false)
      toast.success(`Đã lưu trữ ${data.modifiedCount ?? archivedSet.size} yêu cầu tư vấn.`)
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu trữ hàng loạt.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setBulkArchiving(false)
    }
  }

  function resetFilters() {
    setStatusFilter('all')
    setSearch('')
  }

  const selectedPhone = selectedLead ? sanitizeContactPhone(selectedLead.phone) : null

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Yêu cầu tư vấn</h1>
          <p className="page-subtitle">
            Lead gửi từ form website được lưu trong MongoDB và gửi cảnh báo qua Zalo Bot.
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

      <div className="tab-strip" role="group" aria-label="Lọc theo trạng thái lead">
        <button
          type="button"
          aria-pressed={statusFilter === 'all'}
          className={`tab-pill${statusFilter === 'all' ? ' active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          <span>Tất cả</span>
          <span className="tabular-nums">({statusCounts.all || 0})</span>
        </button>
        <button
          type="button"
          aria-pressed={statusFilter === 'sla_overdue'}
          className={`tab-pill${statusFilter === 'sla_overdue' ? ' active' : ''}`}
          onClick={() => setStatusFilter('sla_overdue')}
        >
          <span>Quá hạn SLA</span>
          <span className="tabular-nums">({statusCounts.sla_overdue || 0})</span>
        </button>
        {STATUSES.map((st) => (
          <button
            key={st.value}
            type="button"
            aria-pressed={statusFilter === st.value}
            className={`tab-pill${statusFilter === st.value ? ' active' : ''}`}
            onClick={() => setStatusFilter(st.value)}
          >
            <span>{st.label}</span>
            <span className="tabular-nums">({statusCounts[st.value] || 0})</span>
          </button>
        ))}
      </div>

      <div className="filter-bar">
        <div className="field filter-grow">
          <label htmlFor="contacts-search" className="field-label">Tìm kiếm</label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              id="contacts-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="input input-with-icon"
              placeholder="Tìm tên, SĐT, email, nhu cầu, ghi chú..."
            />
          </div>
        </div>
        {(search || statusFilter !== 'all') && (
          <button type="button" onClick={resetFilters} className="btn btn-secondary">
            <RotateCcw size={14} aria-hidden="true" />
            <span>Đặt lại bộ lọc</span>
          </button>
        )}
      </div>

      {visibleSelectedIds.length > 0 && (
        <div className="bulk-bar" role="status" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--accent-text)] tabular-nums">
              Đã chọn {visibleSelectedIds.length} yêu cầu
            </span>
            {bulkOverLimit && (
              <span className="badge badge-danger">Tối đa 50 yêu cầu mỗi lần</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds((current) => current.filter((id) => !visibleIdSet.has(id)))}
              className="btn btn-secondary btn-sm"
            >
              Bỏ chọn
            </button>
            <button
              type="button"
              disabled={bulkOverLimit}
              onClick={() => setConfirmBulkArchive(true)}
              className="btn btn-danger-outline btn-sm"
            >
              <Archive size={14} aria-hidden="true" />
              <span>Lưu trữ đã chọn</span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách yêu cầu tư vấn...</p>
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="state-card">
          <h3>{leads.length === 0 ? 'Chưa có yêu cầu tư vấn' : 'Không tìm thấy yêu cầu phù hợp'}</h3>
          <p>
            {leads.length === 0
              ? 'Khi khách gửi form tư vấn trên website, dữ liệu sẽ hiển thị tại đây.'
              : 'Thử đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc trạng thái.'}
          </p>
          {(search || statusFilter !== 'all') && (
            <button type="button" onClick={resetFilters} className="btn btn-secondary">
              <RotateCcw size={14} aria-hidden="true" />
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}>
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả lead đang hiển thị"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                  />
                </th>
                <th>Khách hàng</th>
                <th>Nhu cầu &amp; lời nhắn</th>
                <th>Nguồn &amp; ngày gửi</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.map((lead) => {
                const phoneInfo = sanitizeContactPhone(lead.phone)
                const dupCount = phoneInfo.normalized ? duplicateCounts.get(phoneInfo.normalized) ?? 0 : 0
                const slaOverdue = isLeadSlaOverdue(lead.createdAt, lead.status, nowMs)
                const meta = statusMeta(lead.status)
                const attributionLabel = lead.attribution?.articleId
                  ? `article:${lead.attribution.articleId}`
                  : lead.attribution?.productId
                    ? `product:${lead.attribution.productId}`
                    : lead.attribution?.utm?.campaign
                      ? `utm:${lead.attribution.utm.campaign}`
                      : ''

                return (
                  <tr key={lead.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${lead.name}`}
                        checked={selectedIds.includes(lead.id)}
                        onChange={() => toggleRow(lead.id)}
                      />
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">{lead.name}</span>
                        {slaOverdue && (
                          <span data-testid="sla-overdue-badge" className="badge badge-danger">
                            Quá hạn SLA
                          </span>
                        )}
                        {dupCount >= 2 && (
                          <span data-testid="duplicate-phone-badge" className="badge badge-warning">
                            Trùng SĐT ({dupCount})
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        {phoneInfo.telHref ? (
                          <a href={phoneInfo.telHref} className="tabular-nums font-semibold text-[var(--accent-text)] hover:underline">
                            {phoneInfo.normalized}
                          </a>
                        ) : (
                          <span className="mono text-[var(--muted)]">{lead.phone || 'Không có SĐT'}</span>
                        )}
                        {phoneInfo.zaloHref && (
                          <a
                            href={phoneInfo.zaloHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="badge badge-accent no-underline"
                          >
                            <span>Zalo</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      {lead.email && <p className="mt-0.5 text-xs text-[var(--muted)]">{lead.email}</p>}
                    </td>
                    <td>
                      <p className="font-medium text-[var(--text)]">
                        {lead.interest || 'Chưa chọn nhu cầu'}
                        {lead.budget ? ` · ${lead.budget}` : ''}
                      </p>
                      {lead.message && (
                        <p className="mt-1 max-w-md line-clamp-2 text-xs leading-5 text-[var(--muted)]">
                          {lead.message}
                        </p>
                      )}
                      {lead.internalNote && (
                        <p className="mt-1 max-w-md line-clamp-1 text-xs font-medium text-[var(--accent-text)]">
                          Ghi chú: {lead.internalNote}
                        </p>
                      )}
                    </td>
                    <td>
                      <p className="text-xs font-medium tabular-nums text-[var(--text)]">
                        {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(lead.createdAt))}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">{lead.source || 'website'}</p>
                      {attributionLabel && (
                        <p className="mono mt-0.5 text-xs text-[var(--muted)]">{attributionLabel}</p>
                      )}
                    </td>
                    <td>
                      <select
                        aria-label={`Trạng thái của ${lead.name}`}
                        value={lead.status || 'new'}
                        disabled={updatingId === lead.id}
                        onChange={(event) => void updateStatus(lead.id, event.target.value)}
                        className="select text-xs"
                        style={{ minWidth: '140px' }}
                      >
                        {STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                      <span className={`badge mt-1.5 ${meta.badgeClass}`}>{meta.label}</span>
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={`Chi tiết ${lead.name}`}
                          onClick={() => openDetail(lead)}
                        >
                          <Eye size={15} aria-hidden="true" />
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
        open={Boolean(selectedLead)}
        role="dialog"
        size="wide"
        title={selectedLead ? selectedLead.name : 'Chi tiết yêu cầu'}
        description={selectedLead ? `Mã lead: ${selectedLead.id}` : undefined}
        cancelLabel="Đóng"
        onClose={() => setSelectedLead(null)}
      >
        {selectedLead && (
          <div className="grid gap-4">
            <div className="detail-kv-grid">
              <div className="detail-kv-item">
                <span className="detail-kv-label">Số điện thoại</span>
                <span className="detail-kv-value tabular-nums">
                  {selectedPhone?.normalized || selectedLead.phone || '—'}
                </span>
              </div>
              <div className="detail-kv-item">
                <span className="detail-kv-label">Email</span>
                <span className="detail-kv-value">{selectedLead.email || '—'}</span>
              </div>
              <div className="detail-kv-item">
                <span className="detail-kv-label">Nhu cầu</span>
                <span className="detail-kv-value">{selectedLead.interest || 'Chưa chọn'}</span>
              </div>
              <div className="detail-kv-item">
                <span className="detail-kv-label">Ngân sách</span>
                <span className="detail-kv-value">{selectedLead.budget || '—'}</span>
              </div>
              <div className="detail-kv-item">
                <span className="detail-kv-label">Thời gian gửi</span>
                <span className="detail-kv-value tabular-nums">
                  {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(
                    new Date(selectedLead.createdAt),
                  )}
                </span>
              </div>
              <div className="detail-kv-item">
                <span className="detail-kv-label">Nguồn</span>
                <span className="detail-kv-value">{selectedLead.source || 'website'}</span>
              </div>
            </div>

            <div className="form-inset-panel">
              <p className="detail-kv-label">Nội dung khách gửi</p>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-[var(--text)]">
                {selectedLead.message || 'Khách hàng không để lại ghi chú thêm.'}
              </p>
            </div>

            <div className="field">
              <label htmlFor="lead-internal-note" className="field-label">
                Ghi chú chăm sóc nội bộ
              </label>
              <textarea
                id="lead-internal-note"
                className="textarea"
                maxLength={1000}
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                placeholder="Ghi lịch hẹn gọi lại, cấu hình đã báo giá hoặc lý do lưu trữ..."
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="field-hint tabular-nums">{noteDraft.trim().length}/1000 ký tự</span>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => void saveInternalNote()}
                  className="btn btn-secondary btn-sm"
                >
                  <Save size={14} aria-hidden="true" />
                  <span>{savingNote ? 'Đang lưu...' : 'Lưu ghi chú'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {selectedPhone?.telHref && (
                  <a href={selectedPhone.telHref} className="btn btn-secondary btn-sm">
                    <Phone size={14} aria-hidden="true" />
                    <span>Gọi ngay</span>
                  </a>
                )}
                {selectedPhone?.zaloHref && (
                  <a
                    href={selectedPhone.zaloHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    <span>Nhắn Zalo</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                <span>Trạng thái:</span>
                <select
                  value={selectedLead.status || 'new'}
                  disabled={updatingId === selectedLead.id}
                  onChange={(event) => void updateStatus(selectedLead.id, event.target.value)}
                  className="select text-xs"
                  style={{ width: 'auto', minWidth: '140px' }}
                >
                  {STATUSES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}
      </AdminDialog>

      <AdminDialog
        open={confirmBulkArchive}
        title="Lưu trữ các yêu cầu đã chọn?"
        description={`Chuyển ${visibleSelectedIds.length} yêu cầu tư vấn sang trạng thái Lưu trữ. Bạn vẫn có thể lọc lại sau.`}
        tone="danger"
        confirmLabel="Lưu trữ"
        cancelLabel="Hủy"
        busy={bulkArchiving}
        onConfirm={() => void handleBulkArchive()}
        onClose={() => !bulkArchiving && setConfirmBulkArchive(false)}
      />
    </div>
  )
}
