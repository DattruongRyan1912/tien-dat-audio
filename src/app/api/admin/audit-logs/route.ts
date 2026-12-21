import { NextResponse } from 'next/server'
import { requireAdmin, unauthorizedResponse } from '@/lib/admin-guard'
import { listAdminAuditLogs, parseAuditLogQuery } from '@/lib/audit-log'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  if (!(await requireAdmin())) return unauthorizedResponse()

  const url = new URL(request.url)
  const query = parseAuditLogQuery(url.searchParams)
  if (!query.ok) {
    return NextResponse.json({ error: query.error }, { status: 400 })
  }

  try {
    const data = await listAdminAuditLogs({ limit: query.limit, action: query.action })
    return NextResponse.json(
      { data },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('[admin/audit-logs GET]', error instanceof Error ? error.name : 'unknown_error')
    return NextResponse.json({ error: 'Không thể tải nhật ký hoạt động' }, { status: 503 })
  }
}
