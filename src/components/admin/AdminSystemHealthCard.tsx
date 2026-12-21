'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Bell, Database, KeyRound, LineChart, RefreshCw, Send, ServerCog } from 'lucide-react'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import type { SystemHealthReport } from '@/lib/system-health'

export default function AdminSystemHealthCard() {
  const toast = useAdminToast()
  const [report, setReport] = useState<SystemHealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [testingZalo, setTestingZalo] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [zaloTestMessage, setZaloTestMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/system-health', { cache: 'no-store' })
      if (!response.ok) {
        throw new Error('Không thể kiểm tra trạng thái hệ thống.')
      }
      setReport((await response.json()) as SystemHealthReport)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể kiểm tra trạng thái hệ thống.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function handleTestZalo() {
    setTestingZalo(true)
    setZaloTestMessage('')
    try {
      const response = await fetch('/api/admin/system-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test_zalo' }),
      })
      const body = (await response.json()) as { ok?: boolean; sent?: boolean; reason?: string; messageId?: string }
      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After') || '30'
        const msg = `Vui lòng đợi ${retryAfter} giây trước khi gửi tin kiểm tra lại.`
        setZaloTestMessage(msg)
        toast.warning(msg)
        return
      }
      if (!response.ok) {
        throw new Error('Không thể gửi tin kiểm tra Zalo.')
      }
      if (body.sent) {
        const msg = `Đã gửi tin kiểm tra Zalo thành công${body.messageId ? ` (mã ${body.messageId})` : ''}.`
        setZaloTestMessage(msg)
        toast.success(msg)
      } else {
        const msg = `Chưa gửi được tin Zalo (${body.reason || 'unknown'}).`
        setZaloTestMessage(msg)
        toast.warning(msg)
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể gửi tin kiểm tra Zalo.'
      setZaloTestMessage(msg)
      toast.error(msg)
    } finally {
      setTestingZalo(false)
    }
  }

  return (
    <section className="card mt-6">
      <div className="card-header">
        <div className="flex items-start gap-3">
          <Activity size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
          <div>
            <h2 className="card-title">Trạng thái tích hợp</h2>
            <p className="page-subtitle">
              Kiểm tra kết nối thực tế phía máy chủ (chỉ trả cờ trạng thái, không đọc hay lộ secret).
            </p>
          </div>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} disabled={loading} className="btn btn-secondary btn-sm">
            <RefreshCw size={14} aria-hidden="true" />
            <span>Kiểm tra lại</span>
          </button>
          <button
            type="button"
            onClick={() => void handleTestZalo()}
            disabled={testingZalo}
            className="btn btn-primary btn-sm"
          >
            <Send size={14} aria-hidden="true" />
            <span>{testingZalo ? 'Đang gửi...' : 'Gửi tin kiểm tra Zalo'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      {zaloTestMessage && (
        <div className="alert-banner alert-info mb-4" role="status">
          {zaloTestMessage}
        </div>
      )}

      {loading && !report ? (
        <p className="text-sm text-[var(--muted)]">Đang kiểm tra kết nối...</p>
      ) : report ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div className="form-inset-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database size={15} aria-hidden="true" className="text-[var(--accent-text)]" />
                <span className="text-sm font-bold text-[var(--text)]">MongoDB</span>
              </div>
              <span className={`badge ${report.mongodb.ok ? 'badge-success' : 'badge-danger'}`}>
                {report.mongodb.ok ? 'Hoạt động' : report.mongodb.configured ? 'Lỗi kết nối' : 'Chưa cấu hình'}
              </span>
            </div>
            <p className="mt-2 text-xs tabular-nums text-[var(--muted)]">
              {report.mongodb.ok
                ? `Ping thành công: ${report.mongodb.latencyMs ?? 0} ms`
                : `Mã lỗi: ${report.mongodb.errorCode || 'UNKNOWN'}`}
            </p>
          </div>

          <div className="form-inset-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell size={15} aria-hidden="true" className="text-[var(--accent-text)]" />
                <span className="text-sm font-bold text-[var(--text)]">Zalo Bot</span>
              </div>
              <span
                className={`badge ${
                  report.zalo.valid
                    ? 'badge-success'
                    : report.zalo.configured
                      ? 'badge-warning'
                      : ''
                }`}
              >
                {report.zalo.valid ? 'Hợp lệ' : report.zalo.configured ? 'Thiếu/Sai format' : 'Chưa bật'}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">
              Token: {report.zalo.tokenConfigured ? 'đã nạp' : 'trống'} · Chat ID:{' '}
              {report.zalo.chatIdConfigured ? 'đã nạp' : 'trống'}
            </p>
          </div>

          <div className="form-inset-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <LineChart size={15} aria-hidden="true" className="text-[var(--accent-text)]" />
                <span className="text-sm font-bold text-[var(--text)]">Microsoft Clarity</span>
              </div>
              <span
                className={`badge ${
                  report.clarity.valid
                    ? 'badge-success'
                    : report.clarity.configured
                      ? 'badge-warning'
                      : ''
                }`}
              >
                {report.clarity.valid ? 'Hợp lệ' : report.clarity.configured ? 'Sai format' : 'Chưa bật'}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">
              {report.clarity.configured ? 'Đã có biến NEXT_PUBLIC_CLARITY_ID' : 'Chưa bật heatmap'}
            </p>
          </div>

          <div className="form-inset-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ServerCog size={15} aria-hidden="true" className="text-[var(--accent-text)]" />
                <span className="text-sm font-bold text-[var(--text)]">DeepSeek AI</span>
              </div>
              <span className={`badge ${report.deepseek.configured ? 'badge-success' : ''}`}>
                {report.deepseek.configured ? 'Đã nạp' : 'Chưa bật'}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">
              Môi trường runtime: <span className="mono font-semibold text-[var(--text)]">{report.nodeEnv}</span>
            </p>
          </div>

          <div className="form-inset-panel">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound size={15} aria-hidden="true" className="text-[var(--accent-text)]" />
                <span className="text-sm font-bold text-[var(--text)]">Session Secret</span>
              </div>
              <span className={`badge ${report.sessionSecret.configured ? 'badge-success' : 'badge-warning'}`}>
                {report.sessionSecret.configured ? 'Đã nạp' : 'Dùng dev fallback'}
              </span>
            </div>
            <p className="mt-2 text-xs tabular-nums text-[var(--muted)]">
              Kiểm tra lúc{' '}
              {new Intl.DateTimeFormat('vi-VN', { timeStyle: 'medium', dateStyle: 'short' }).format(
                new Date(report.checkedAt),
              )}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  )
}
