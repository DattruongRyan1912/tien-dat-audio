'use client'

import dynamic from 'next/dynamic'
import { Bot, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuickActionsAssistant } from '@/components/sonic/PublicQuickActions'

const AssistantWidget = dynamic(() => import('./AssistantWidget'), {
  ssr: false,
  loading: () => (
    <div className="fixed bottom-[calc(58px+env(safe-area-inset-bottom))] left-2 z-40 md:bottom-8 md:left-7">
      <button type="button" disabled aria-label="Đang mở trợ lý tư vấn" className="flex h-11 items-center gap-2 border border-[var(--sonic-gold)] bg-[var(--sonic-surface)] px-3 text-xs font-bold uppercase tracking-[0.1em] text-[var(--sonic-text)] opacity-80 md:h-12 md:px-4">
        <LoaderCircle size={17} className="animate-spin text-[var(--sonic-gold)]" />
        <span className="hidden sm:inline">Đang mở</span>
      </button>
    </div>
  ),
})

export default function AssistantWidgetGate() {
  const shared = useQuickActionsAssistant()
  const [localEnabled, setLocalEnabled] = useState(false)
  const [localActivated, setLocalActivated] = useState(false)

  useEffect(() => {
    if (shared) return
    let active = true
    void fetch('/api/assistant/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return false
        const payload = await response.json() as { data?: { enabled?: boolean } }
        return payload.data?.enabled === true
      })
      .then((available) => { if (active) setLocalEnabled(available) })
      .catch(() => { if (active) setLocalEnabled(false) })
    return () => { active = false }
  }, [shared])

  const enabled = shared ? shared.enabled : localEnabled
  const activated = shared ? shared.activated : localActivated

  if (!enabled) return null
  if (activated) return <AssistantWidget initialOpen open={shared?.open} onOpenChange={shared?.setOpen} />

  return (
    <div className="hidden md:block fixed bottom-8 left-7 z-40">
      <button
        type="button"
        onClick={() => (shared ? shared.activate() : setLocalActivated(true))}
        aria-label="Mở trợ lý tư vấn"
        className="flex h-12 items-center gap-2 border border-[var(--sonic-gold)] bg-[var(--sonic-surface)] px-4 text-xs font-bold uppercase tracking-[0.1em] text-[var(--sonic-text)] shadow-[0_0_20px_var(--sonic-gold-soft)] transition-transform hover:-translate-y-1"
      >
        <Bot size={17} className="text-[var(--sonic-gold)]" />
        <span className="hidden sm:inline">Hỏi trợ lý</span>
      </button>
    </div>
  )
}
