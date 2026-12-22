'use client'

import { usePathname } from 'next/navigation'
import SonicHeader from '@/components/sonic/SonicHeader'
import SonicFooter from '@/components/sonic/SonicFooter'
import PublicQuickActions from '@/components/sonic/PublicQuickActions'
import type { BusinessProfile } from '@/lib/business-profile'
import AssistantWidgetGate from '@/modules/assistant/presentation/AssistantWidgetGate'

interface ConditionalLayoutProps {
  children: React.ReactNode
  profile: BusinessProfile
}

export default function ConditionalLayout({ children, profile }: ConditionalLayoutProps) {
  const pathname = usePathname()
  
  // Check if current route is admin
  const isAdminRoute = pathname?.startsWith('/admin')
  
  // For admin routes, don't show header and footer
  if (isAdminRoute) {
    return <>{children}</>
  }
  
  // For non-admin routes, show header and footer
  return (
    <>
      <SonicHeader />
      <main>
        {children}
      </main>
      <PublicQuickActions profile={profile}>
        <AssistantWidgetGate />
      </PublicQuickActions>
      <SonicFooter profile={profile} />
    </>
  )
}
