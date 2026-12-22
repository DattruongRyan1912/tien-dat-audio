'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { BusinessProfile } from '@/lib/business-profile'
import FloatingContact from './FloatingContact'
import MobileBottomBar from './MobileBottomBar'

interface QuickActionsAssistantState {
  enabled: boolean
  activated: boolean
  open: boolean
  activate: () => void
  setOpen: (next: boolean) => void
}

const QuickActionsAssistantContext = createContext<QuickActionsAssistantState | null>(null)

export function useQuickActionsAssistant() {
  return useContext(QuickActionsAssistantContext)
}

export default function PublicQuickActions({
  profile,
  children,
}: {
  profile: BusinessProfile
  children: React.ReactNode
}) {
  const [enabled, setEnabled] = useState(false)
  const [activated, setActivated] = useState(false)
  const [open, setOpenState] = useState(false)

  useEffect(() => {
    let active = true
    void fetch('/api/assistant/session', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return false
        const payload = (await response.json()) as { data?: { enabled?: boolean } }
        return payload.data?.enabled === true
      })
      .then((available) => {
        if (active) setEnabled(available)
      })
      .catch(() => {
        if (active) setEnabled(false)
      })
    return () => {
      active = false
    }
  }, [])

  const activate = useCallback(() => {
    setActivated(true)
    setOpenState(true)
  }, [])

  const setOpen = useCallback((next: boolean) => {
    if (next) setActivated(true)
    setOpenState(next)
  }, [])

  const handleToggleAssistant = useCallback(() => {
    setActivated(true)
    setOpenState((current) => !current)
  }, [])

  const contextValue = useMemo<QuickActionsAssistantState>(
    () => ({ enabled, activated, open, activate, setOpen }),
    [enabled, activated, open, activate, setOpen],
  )

  return (
    <QuickActionsAssistantContext.Provider value={contextValue}>
      {children}
      <FloatingContact profile={profile} />
      <MobileBottomBar
        phone={profile.phone}
        assistantEnabled={enabled}
        assistantOpen={open}
        onToggleAssistant={handleToggleAssistant}
      />
    </QuickActionsAssistantContext.Provider>
  )
}
