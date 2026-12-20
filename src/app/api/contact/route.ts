import { createLead, hasRecentLeadByPhone } from '@/lib/admin-repository'
import { consumeContactRateLimit, handleContactSubmission } from '@/lib/contact-guard'
import { hasMongoConfig } from '@/lib/mongodb'
import { notifyNewLeadViaZalo } from '@/lib/zalo-lead-notifier'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  return handleContactSubmission(request, {
    hasMongoConfig,
    consumeRateLimit: consumeContactRateLimit,
    createLead,
    hasRecentLeadByPhone,
    notifyNewLead: (lead, options) => notifyNewLeadViaZalo(lead, options),
  })
}
