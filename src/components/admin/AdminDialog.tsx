'use client'

import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'

export interface AdminDialogProps {
  open: boolean
  title: string
  description?: string
  role?: 'alertdialog' | 'dialog'
  size?: 'default' | 'wide'
  tone?: 'danger' | 'primary'
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
  onConfirm?: () => void
  onClose: () => void
  children?: React.ReactNode
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function AdminDialog({
  open,
  title,
  description,
  role,
  size = 'default',
  tone = 'primary',
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  busy = false,
  onConfirm,
  onClose,
  children,
}: AdminDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const cancelBtnRef = useRef<HTMLButtonElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  const busyRef = useRef(busy)

  onCloseRef.current = onClose
  busyRef.current = busy

  const resolvedRole = role ?? (onConfirm ? 'alertdialog' : 'dialog')
  const hasConfirm = Boolean(onConfirm)

  useEffect(() => {
    if (!open) return

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (hasConfirm && cancelBtnRef.current) {
      cancelBtnRef.current.focus()
    } else if (closeBtnRef.current) {
      closeBtnRef.current.focus()
    } else if (panelRef.current) {
      const first = panelRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      first?.focus()
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busyRef.current) {
          event.preventDefault()
          onCloseRef.current()
        }
        return
      }

      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null,
      )
      if (focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (event.shiftKey) {
        if (active === first || !panelRef.current.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !panelRef.current.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      const prev = previousFocusRef.current
      if (prev && prev.isConnected) {
        prev.focus()
      }
    }
  }, [open, hasConfirm])

  if (!open) return null

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose()
        }
      }}
    >
      <div
        ref={panelRef}
        role={resolvedRole}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`dialog-panel${size === 'wide' ? ' dialog-panel-wide' : ''}`}
      >
        <div className="dialog-header">
          <div className="min-w-0">
            <h2 id={titleId} className="dialog-title">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="dialog-description">
                {description}
              </p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="dialog-close-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Đóng hộp thoại"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {children}

        {onConfirm ? (
          <div className="dialog-footer">
            <button
              ref={cancelBtnRef}
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={busy}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? 'Đang xử lý...' : confirmLabel}
            </button>
          </div>
        ) : (
          <div className="dialog-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              {cancelLabel === 'Hủy' ? 'Đóng' : cancelLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
