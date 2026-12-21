import { NextResponse } from 'next/server'
import { validateBulkArchiveLeadsPayload, validateLeadUpdatePayload } from '@/lib/admin-contacts-policy'
import { requireAdmin, unauthorizedResponse } from '@/lib/admin-guard'
import { bulkArchiveLeads, listLeads, serializeMongoDocument, updateLead } from '@/lib/admin-repository'
import { recordAdminAuditLog } from '@/lib/audit-log'
import { hasMongoConfig } from '@/lib/mongodb'

export const runtime = 'nodejs'

export async function GET() {
  if (!(await requireAdmin())) return unauthorizedResponse()
  try {
    const data = (await listLeads()).map((lead) => serializeMongoDocument(lead as unknown as Record<string, unknown>))
    return NextResponse.json({ data })
  } catch (error) {
    console.error('[admin/contacts GET]', error instanceof Error ? error.name : 'unknown_error')
    return NextResponse.json({ error: 'Chưa kết nối được MongoDB' }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON không hợp lệ' }, { status: 400 })
  }

  const parsed = validateLeadUpdatePayload(payload)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  if (!hasMongoConfig()) {
    return NextResponse.json({ error: 'Chưa kết nối được MongoDB' }, { status: 503 })
  }

  try {
    const update: { status?: string; internalNote?: string } = {}
    if (parsed.status !== undefined) update.status = parsed.status
    if (parsed.internalNote !== undefined) update.internalNote = parsed.internalNote

    const lead = await updateLead(parsed.id, update)
    if (!lead) return NextResponse.json({ error: 'Không tìm thấy liên hệ' }, { status: 404 })

    const noteUpdated = parsed.internalNote !== undefined
    const summaryParts: string[] = []
    if (parsed.status !== undefined) summaryParts.push(`trạng thái=${parsed.status}`)
    if (noteUpdated) summaryParts.push('cập nhật ghi chú nội bộ')

    await recordAdminAuditLog({
      actor: session.username,
      action: 'lead.update',
      targetType: 'lead',
      targetId: parsed.id,
      summary: `Cập nhật lead: ${summaryParts.join(', ')}`,
      meta: {
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        noteUpdated,
      },
    })

    return NextResponse.json({ data: serializeMongoDocument(lead as unknown as Record<string, unknown>) })
  } catch (error) {
    console.error('[admin/contacts PUT]', error instanceof Error ? error.name : 'unknown_error')
    return NextResponse.json({ error: 'Không thể cập nhật liên hệ' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const session = await requireAdmin()
  if (!session) return unauthorizedResponse()

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: 'JSON không hợp lệ' }, { status: 400 })
  }

  const parsed = validateBulkArchiveLeadsPayload(payload)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  if (!hasMongoConfig()) {
    return NextResponse.json({ error: 'Chưa kết nối được MongoDB' }, { status: 503 })
  }

  try {
    const modifiedCount = await bulkArchiveLeads(parsed.ids)
    await recordAdminAuditLog({
      actor: session.username,
      action: 'lead.bulk_archive',
      targetType: 'lead',
      summary: `Lưu trữ hàng loạt ${modifiedCount}/${parsed.ids.length} lead`,
      meta: { requestedCount: parsed.ids.length, modifiedCount },
    })
    return NextResponse.json({ modifiedCount })
  } catch (error) {
    console.error('[admin/contacts PATCH]', error instanceof Error ? error.name : 'unknown_error')
    return NextResponse.json({ error: 'Không thể lưu trữ hàng loạt liên hệ' }, { status: 500 })
  }
}
