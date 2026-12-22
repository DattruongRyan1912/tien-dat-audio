'use client'

import { Bot, MessageCircle, Phone } from 'lucide-react'

interface MobileBottomBarProps {
  phone: string
  assistantEnabled: boolean
  assistantOpen: boolean
  onToggleAssistant: () => void
}

export default function MobileBottomBar({
  phone,
  assistantEnabled,
  assistantOpen,
  onToggleAssistant,
}: MobileBottomBarProps) {
  const phoneDigits = phone.replace(/\D/g, '') || '0934995657'
  const phoneDisplay =
    phoneDigits.length === 10
      ? `${phoneDigits.slice(0, 4)} ${phoneDigits.slice(4, 7)} ${phoneDigits.slice(7)}`
      : phone

  return (
    <nav
      data-testid="mobile-bottom-bar"
      aria-label="Hành động nhanh trên di động"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] md:hidden"
    >
      <div className={`grid ${assistantEnabled ? 'grid-cols-3' : 'grid-cols-2'} divide-x divide-slate-200`}>
        <a
          href={`tel:${phoneDigits}`}
          data-analytics-event="phone_click"
          aria-label={`Gọi ${phoneDisplay}`}
          className="flex min-h-[52px] items-center justify-center gap-1.5 px-2 text-xs font-bold text-[#b71c1c] transition-colors active:bg-[#fef2f2]"
        >
          <Phone size={16} aria-hidden="true" className="shrink-0" />
          <span>Gọi</span>
        </a>

        <a
          href={`https://zalo.me/${phoneDigits}`}
          data-analytics-event="zalo_click"
          target="_blank"
          rel="noreferrer"
          aria-label="Zalo tư vấn nhanh"
          className="flex min-h-[52px] items-center justify-center gap-1.5 px-2 text-xs font-bold text-[#0052cc] transition-colors active:bg-blue-50"
        >
          <MessageCircle size={16} aria-hidden="true" className="shrink-0" />
          <span>Zalo</span>
        </a>

        {assistantEnabled && (
          <button
            type="button"
            onClick={onToggleAssistant}
            aria-expanded={assistantOpen}
            aria-label={assistantOpen ? 'Hỏi AI - Đang mở' : 'Hỏi AI tư vấn'}
            className={`flex min-h-[52px] items-center justify-center gap-1.5 px-2 text-xs font-bold transition-colors ${
              assistantOpen
                ? 'bg-[#fef2f2] text-[#b71c1c]'
                : 'text-[#0f172a] active:bg-slate-100'
            }`}
          >
            <Bot size={16} aria-hidden="true" className="shrink-0" />
            <span>Hỏi AI</span>
          </button>
        )}
      </div>
    </nav>
  )
}
