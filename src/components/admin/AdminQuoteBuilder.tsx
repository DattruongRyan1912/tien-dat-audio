'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Plus, Printer, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import { computeQuoteTotals, formatQuoteZaloText } from '@/lib/admin-ui-helpers'

type CatalogOption = {
  key: string
  kind: 'product' | 'combo'
  name: string
  meta: string
  unitPrice: number
}

type QuoteItem = {
  key: string
  name: string
  unitPrice: number
  quantity: number
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.max(0, Math.round(amount)))} đ`
}

export default function AdminQuoteBuilder() {
  const toast = useAdminToast()
  const [options, setOptions] = useState<CatalogOption[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<QuoteItem[]>([])
  const [customerName, setCustomerName] = useState('')
  const [roomNotes, setRoomNotes] = useState('')
  const [discountMode, setDiscountMode] = useState<'vnd' | 'percent'>('vnd')
  const [discountValue, setDiscountValue] = useState('0')
  const [zaloFallback, setZaloFallback] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const [productsRes, combosRes] = await Promise.all([
        fetch('/api/admin/products'),
        fetch('/api/admin/combos'),
      ])
      const catalog: CatalogOption[] = []
      if (productsRes.ok) {
        const products = (await productsRes.json()) as Array<{
          id: string
          name: string
          brand?: string
          category?: string
          price?: number
        }>
        for (const p of products) {
          catalog.push({
            key: `product:${p.id}`,
            kind: 'product',
            name: p.name,
            meta: [p.brand, p.category].filter(Boolean).join(' / ') || 'Sản phẩm',
            unitPrice: Number.isFinite(Number(p.price)) && Number(p.price) > 0 ? Math.round(Number(p.price)) : 0,
          })
        }
      }
      if (combosRes.ok) {
        const comboPayload = (await combosRes.json()) as {
          combos?: Array<{ id: string; title: string; comboPrice?: number; originalPrice?: number; contentType?: string }>
        }
        for (const c of comboPayload.combos || []) {
          if (c.contentType === 'post') continue
          const rawPrice = Number(c.comboPrice ?? c.originalPrice ?? 0)
          catalog.push({
            key: `combo:${c.id}`,
            kind: 'combo',
            name: c.title,
            meta: 'Combo phối ghép',
            unitPrice: Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0,
          })
        }
      }
      setOptions(catalog)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải danh sách sản phẩm/combo.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filteredOptions = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('vi')
    if (!needle) return options
    return options.filter((opt) => `${opt.name} ${opt.meta}`.toLocaleLowerCase('vi').includes(needle))
  }, [options, search])

  const totals = useMemo(
    () => computeQuoteTotals(items, { mode: discountMode, value: Number(discountValue) }),
    [discountMode, discountValue, items],
  )

  function addItem(opt: CatalogOption) {
    setItems((current) => {
      const existing = current.find((item) => item.key === opt.key)
      if (existing) {
        return current.map((item) => (item.key === opt.key ? { ...item, quantity: item.quantity + 1 } : item))
      }
      return [...current, { key: opt.key, name: opt.name, unitPrice: opt.unitPrice, quantity: 1 }]
    })
  }

  function updateQuantity(key: string, raw: string) {
    const parsed = Math.floor(Number(raw))
    const safeQty = Number.isFinite(parsed) && parsed > 0 ? parsed : 1
    setItems((current) => current.map((item) => (item.key === key ? { ...item, quantity: safeQty } : item)))
  }

  function updateUnitPrice(key: string, raw: string) {
    const parsed = Math.round(Number(raw))
    const safePrice = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
    setItems((current) => current.map((item) => (item.key === key ? { ...item, unitPrice: safePrice } : item)))
  }

  function removeItem(key: string) {
    setItems((current) => current.filter((item) => item.key !== key))
  }

  async function copyZaloMessage() {
    if (items.length === 0) {
      toast.warning('Vui lòng thêm ít nhất một thiết bị hoặc combo.')
      return
    }
    const text = formatQuoteZaloText({
      customerName,
      roomNotes,
      items,
      totals,
      siteUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
    })
    try {
      await navigator.clipboard.writeText(text)
      setZaloFallback('')
      toast.success('Đã sao chép mẫu báo giá Zalo.')
    } catch {
      setZaloFallback(text)
      toast.warning('Trình duyệt chặn tự động sao chép. Hãy sao chép thủ công trong ô bên dưới.')
    }
  }

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header admin-no-print">
        <div>
          <h1 className="page-title">Báo giá nhanh</h1>
          <p className="page-subtitle">
            Lập cấu hình từ sản phẩm &amp; combo thật, sao chép tin nhắn Zalo hoặc in báo giá A4.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Tải lại dữ liệu</span>
          </button>
          <button
            type="button"
            onClick={() => void copyZaloMessage()}
            className="btn btn-secondary"
          >
            <Copy size={15} aria-hidden="true" />
            <span>Sao chép tin nhắn Zalo</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={items.length === 0}
            className="btn btn-primary"
          >
            <Printer size={15} aria-hidden="true" />
            <span>In báo giá / Lưu PDF</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4 admin-no-print" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.15fr]">
        {/* Left: Catalog Picker */}
        <section className="card admin-no-print">
          <div className="card-header">
            <div>
              <h2 className="card-title">Chọn thiết bị &amp; combo</h2>
              <p className="page-subtitle">Nhấn Thêm để đưa vào phiếu báo giá.</p>
            </div>
          </div>

          <div className="field mb-4">
            <label htmlFor="quote-catalog-search" className="field-label">Tìm trong catalog</label>
            <div className="relative">
              <Search
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                id="quote-catalog-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="input input-with-icon"
                placeholder="Loa, amply, combo..."
              />
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-[var(--muted)]">Đang tải danh sách sản phẩm và combo...</p>
          ) : filteredOptions.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Không tìm thấy thiết bị phù hợp.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {filteredOptions.slice(0, 40).map((opt) => (
                <div key={opt.key} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--text)]">{opt.name}</span>
                      <span className={`badge ${opt.kind === 'combo' ? 'badge-accent' : ''}`}>
                        {opt.kind === 'combo' ? 'Combo' : 'Sản phẩm'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {opt.meta} ·{' '}
                      <span className="tabular-nums font-semibold text-[var(--text)]">
                        {opt.unitPrice > 0 ? formatVnd(opt.unitPrice) : 'Giá liên hệ'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addItem(opt)}
                    aria-label={`Thêm ${opt.name}`}
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Thêm</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Printable Quote Sheet */}
        <section className="card quote-print-sheet">
          <div className="card-header">
            <div>
              <h2 className="card-title">Phiếu báo giá Tiến Đạt Audio</h2>
              <p className="page-subtitle">Ngày lập: {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date())}</p>
            </div>
          </div>

          <div className="form-grid mb-5">
            <label className="field">
              <span className="field-label">Tên khách hàng</span>
              <input
                aria-label="Tên khách hàng"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                className="input"
                placeholder="Anh Minh / Chị Lan"
              />
            </label>
            <label className="field">
              <span className="field-label">Ghi chú phòng &amp; lắp đặt</span>
              <input
                aria-label="Ghi chú phòng & lắp đặt"
                value={roomNotes}
                onChange={(event) => setRoomNotes(event.target.value)}
                className="input"
                placeholder="Phòng khách 28m2, lắp tại Quảng Ngãi"
              />
            </label>
          </div>

          {items.length === 0 ? (
            <div className="state-card">
              <h3>Chưa có thiết bị trong báo giá</h3>
              <p>Chọn sản phẩm hoặc combo ở cột bên trái để bắt đầu lập cấu hình.</p>
            </div>
          ) : (
            <div className="table-wrap mb-5">
              <table className="admin-table" style={{ minWidth: '420px' }}>
                <thead>
                  <tr>
                    <th>Thiết bị</th>
                    <th>Đơn giá (VNĐ)</th>
                    <th>SL</th>
                    <th className="text-right">Thành tiền</th>
                    <th className="text-right admin-no-print">Xóa</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.key}>
                      <td className="font-semibold text-[var(--text)]">{item.name}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          aria-label={`Đơn giá ${item.name}`}
                          value={item.unitPrice}
                          onChange={(event) => updateUnitPrice(item.key, event.target.value)}
                          className="input tabular-nums"
                          style={{ width: '115px', minHeight: '32px', padding: '0.25rem 0.5rem' }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="1"
                          aria-label={`Số lượng ${item.name}`}
                          value={item.quantity}
                          onChange={(event) => updateQuantity(item.key, event.target.value)}
                          className="input tabular-nums"
                          style={{ width: '64px', minHeight: '32px', padding: '0.25rem 0.5rem' }}
                        />
                      </td>
                      <td className="text-right font-semibold tabular-nums">
                        {item.unitPrice > 0 ? formatVnd(item.unitPrice * item.quantity) : 'Liên hệ'}
                      </td>
                      <td className="text-right admin-no-print">
                        <button
                          type="button"
                          onClick={() => removeItem(item.key)}
                          className="btn-icon btn-icon-danger"
                          aria-label={`Xóa ${item.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="form-grid mb-5 admin-no-print">
            <label className="field">
              <span className="field-label">Kiểu chiết khấu</span>
              <select
                aria-label="Kiểu chiết khấu"
                value={discountMode}
                onChange={(event) => setDiscountMode(event.target.value as 'vnd' | 'percent')}
                className="select"
              >
                <option value="vnd">VNĐ</option>
                <option value="percent">Phần trăm (%)</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Giá trị chiết khấu</span>
              <input
                type="number"
                min="0"
                aria-label="Giá trị chiết khấu"
                value={discountValue}
                onChange={(event) => setDiscountValue(event.target.value)}
                className="input tabular-nums"
              />
            </label>
          </div>

          <div className="form-inset-panel grid gap-2 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[var(--muted)]">Tạm tính</span>
              <span className="font-semibold tabular-nums text-[var(--text)]">{formatVnd(totals.subtotal)}</span>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-[var(--muted)]">Chiết khấu</span>
                <span className="font-semibold tabular-nums text-[var(--danger-text)]">
                  -{formatVnd(totals.discountAmount)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-2">
              <span className="font-bold text-[var(--text)]">Tổng cộng</span>
              <span className="text-lg font-bold tabular-nums text-[var(--accent-text)]">
                {formatVnd(totals.total)}
              </span>
            </div>
          </div>

          {zaloFallback && (
            <div className="field mt-5 admin-no-print">
              <label htmlFor="quote-zalo-fallback" className="field-label">
                Nội dung báo giá Zalo (sao chép thủ công)
              </label>
              <textarea
                id="quote-zalo-fallback"
                data-testid="quote-zalo-fallback"
                readOnly
                value={zaloFallback}
                className="textarea mono text-xs"
                style={{ minHeight: '160px' }}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
