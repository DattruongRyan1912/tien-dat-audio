import { NextResponse } from 'next/server'
import { requireAdmin, unauthorizedResponse } from '@/lib/admin-guard'
import { getSystemHealth, runZaloHealthTest } from '@/lib/system-health'

export const runtime = 'nodejs'

export async function GET() {
  if (!(await requireAdmin())) return unauthorizedResponse()
  const report = await getSystemHealth()
  return NextResponse.json(report, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()

  let body: { action?: unknown }
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: 'Payload không hợp lệ' }, { status: 400 })
    }
    body = parsed as { action?: unknown }
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON không hợp lệ' }, { status: 400 })
  }

  if (body.action !== 'test_zalo') {
    return NextResponse.json({ ok: false, error: 'Hành động không được hỗ trợ' }, { status: 400 })
  }

  const result = await runZaloHealthTest(session.username)
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
  if (result.retryAfter) {
    headers['Retry-After'] = String(result.retryAfter)
  }
  return NextResponse.json(result.body, { status: result.status, headers })
}
