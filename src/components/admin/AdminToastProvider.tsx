'use client'

import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

type ToastTone = 'success' | 'error' | 'warning' | 'info'

type ToastItem = {
  id: string
  tone: ToastTone
  message: string
}

type AdminToastContextValue = {
  pushToast: (tone: ToastTone, message: string) => void
  success: (message: string) => void
  error: (message: string) => void
  warning: (message: string) => void
  info: (message: string) => void
}

const MAX_TOASTS = 4
const TOAST_TTL_MS = 4500

const AdminToastContext = createContext<AdminToastContextValue | null>(null)

export function AdminToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const counterRef = useRef(0)

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id)
      setToasts((current) => current.filter((item) => item.id !== id))
    },
    [clearTimer],
  )

  const pushToast = useCallback(
    (tone: ToastTone, message: string) => {
      const trimmed = message.trim()
      if (!trimmed) return
      counterRef.current += 1
      const id = `admin-toast-${Date.now()}-${counterRef.current}`

      setToasts((current) => {
        const next = [...current, { id, tone, message: trimmed }]
        if (next.length > MAX_TOASTS) {
          const evicted = next.splice(0, next.length - MAX_TOASTS)
          for (const item of evicted) {
            clearTimer(item.id)
          }
        }
        return next
      })

      const timer = setTimeout(() => {
        timersRef.current.delete(id)
        setToasts((current) => current.filter((item) => item.id !== id))
      }, TOAST_TTL_MS)
      timersRef.current.set(id, timer)
    },
    [clearTimer],
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const value = useMemo<AdminToastContextValue>(
    () => ({
      pushToast,
      success: (message) => pushToast('success', message),
      error: (message) => pushToast('error', message),
      warning: (message) => pushToast('warning', message),
      info: (message) => pushToast('info', message),
    }),
    [pushToast],
  )

  return (
    <AdminToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-relevant="additions text">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`toast-item toast-${toast.tone}`}
          >
            <p className="toast-message">{toast.message}</p>
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => dismiss(toast.id)}
              aria-label="Đóng thông báo"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </AdminToastContext.Provider>
  )
}

export function useAdminToast(): AdminToastContextValue {
  const ctx = useContext(AdminToastContext)
  if (!ctx) {
    throw new Error('useAdminToast must be used within AdminToastProvider')
  }
  return ctx
}
