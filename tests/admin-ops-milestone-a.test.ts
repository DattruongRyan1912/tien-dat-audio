import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  validateBulkArchiveLeadsPayload,
  validateLeadUpdatePayload,
} from '@/lib/admin-contacts-policy'
import {
  createAdminLoginRateLimiter,
  createZaloTestRateLimiter,
  handleAdminLogin,
} from '@/lib/admin-security'
import {
  filterAdminLeads,
  isAdminNavActive,
  isLeadSlaOverdue,
  resolveAdminBreadcrumb,
} from '@/lib/admin-ui-helpers'
import {
  buildAuditLogEntry,
  parseAuditLogQuery,
  recordAdminAuditLog,
  sanitizeAuditMeta,
} from '@/lib/audit-log'
import {
  getSystemHealth,
  runZaloHealthTest,
} from '@/lib/system-health'

function readSource(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('TC-MOA-1: lead SLA overdue check, filtering by SLA & internalNote, and valid PUT payloads', () => {
  const nowMs = Date.parse('2026-12-21T10:00:00.000Z')
  assert.equal(isLeadSlaOverdue('2026-12-21T07:59:59.999Z', 'new', nowMs, 2), true)
  assert.equal(isLeadSlaOverdue('2026-12-21T08:00:00.000Z', 'new', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T05:00:00.000Z', 'contacted', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T05:00:00.000Z', 'archived', nowMs, 2), false)

  const leads = [
    { id: '1', name: 'A', phone: '0934995657', createdAt: '2026-12-21T07:59:59.999Z', status: 'new' },
    { id: '2', name: 'B', phone: '0911222333', createdAt: '2026-12-21T08:00:00.000Z', status: 'new' },
    { id: '3', name: 'C', phone: '0905111222', createdAt: '2026-12-21T09:00:00.000Z', status: 'new' },
    {
      id: '4',
      name: 'D',
      phone: '0988777666',
      createdAt: '2026-12-21T05:00:00.000Z',
      status: 'contacted',
      internalNote: 'Hẹn gọi lại chiều thứ 5',
    },
    { id: '5', name: 'E', phone: '0977666555', createdAt: '2026-12-21T05:00:00.000Z', status: 'archived' },
  ]

  const overdue = filterAdminLeads(leads, { status: 'sla_overdue', search: '', nowMs })
  assert.deepEqual(overdue.map((item) => item.id), ['1'])

  const byNote = filterAdminLeads(leads, { status: 'all', search: 'chiều thứ 5', nowMs })
  assert.deepEqual(byNote.map((item) => item.id), ['4'])

  const noteOnly = validateLeadUpdatePayload({
    id: '507f1f77bcf86cd799439011',
    internalNote: '  Gọi lại 16h  ',
  })
  assert.deepEqual(noteOnly, {
    ok: true,
    id: '507f1f77bcf86cd799439011',
    internalNote: 'Gọi lại 16h',
  })

  const clearNote = validateLeadUpdatePayload({
    id: '507f1f77bcf86cd799439011',
    internalNote: '',
  })
  assert.deepEqual(clearNote, {
    ok: true,
    id: '507f1f77bcf86cd799439011',
    internalNote: '',
  })

  const statusOnly = validateLeadUpdatePayload({
    id: '507f1f77bcf86cd799439011',
    status: 'qualified',
  })
  assert.equal(statusOnly.ok, true)
  if (statusOnly.ok) {
    assert.equal(statusOnly.status, 'qualified')
    assert.equal(statusOnly.internalNote, undefined)
  }
})

test('TC-MOA-2: edge cases and negative validation for SLA, PUT lead update, and PATCH bulk archive', () => {
  const nowMs = Date.parse('2026-12-21T10:00:00.000Z')
  assert.equal(isLeadSlaOverdue('', 'new', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue('not-a-date', 'new', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue(null, 'new', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T11:00:00.000Z', 'new', nowMs, 2), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T05:00:00.000Z', 'new', nowMs, 0), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T05:00:00.000Z', 'new', nowMs, -1), false)
  assert.equal(isLeadSlaOverdue('2026-12-21T05:00:00.000Z', 'new', Number.NaN, 2), false)

  for (const invalid of [
    null,
    [],
    { id: 'lead-1', status: 'new' },
    { id: '123456789012', status: 'new' },
    { id: '507f1f77bcf86cd799439011' },
    { id: '507f1f77bcf86cd799439011', status: 'deleted' },
    { id: '507f1f77bcf86cd799439011', internalNote: 'a'.repeat(1001) },
    { id: '507f1f77bcf86cd799439011', internalNote: 12345 },
    { id: '507f1f77bcf86cd799439011', internalNote: { text: 'x' } },
  ]) {
    const res = validateLeadUpdatePayload(invalid)
    assert.equal(res.ok, false, `Expected invalid payload to fail: ${JSON.stringify(invalid)}`)
  }

  const maxNote = validateLeadUpdatePayload({
    id: '507f1f77bcf86cd799439011',
    internalNote: 'a'.repeat(1000),
  })
  assert.equal(maxNote.ok, true)

  const deduped = validateBulkArchiveLeadsPayload({
    ids: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439011'],
    status: 'archived',
  })
  assert.deepEqual(deduped, {
    ok: true,
    ids: ['507f1f77bcf86cd799439011'],
    status: 'archived',
  })

  const fiftyIds = Array.from({ length: 50 }, (_, idx) => idx.toString(16).padStart(24, '0'))
  assert.equal(validateBulkArchiveLeadsPayload({ ids: fiftyIds, status: 'archived' }).ok, true)

  const fiftyOneIds = Array.from({ length: 51 }, (_, idx) => idx.toString(16).padStart(24, '0'))
  for (const invalid of [
    { ids: [], status: 'archived' },
    { ids: fiftyOneIds, status: 'archived' },
    { ids: ['507f1f77bcf86cd799439011', 'bad-id'], status: 'archived' },
    { ids: ['507f1f77bcf86cd799439011'], status: 'closed' },
    { ids: ['507f1f77bcf86cd799439011'], status: 'deleted' },
    { ids: 'not-array', status: 'archived' },
  ]) {
    assert.equal(validateBulkArchiveLeadsPayload(invalid).ok, false, `Expected invalid bulk payload to fail: ${JSON.stringify(invalid)}`)
  }
})

test('TC-MOA-3: login rate limiter locks after 5 failures, protects locked buckets from eviction, skips verify when locked, and handles bad JSON', async () => {
  let nowMs = Date.parse('2026-12-21T10:00:00.000Z')
  const limiter = createAdminLoginRateLimiter({
    windowMs: 15 * 60_000,
    maxFailures: 5,
    maxBuckets: 3,
    now: () => nowMs,
  })
  const auditEvents: Array<{ action: string; summary: string; meta?: Record<string, unknown> }> = []
  let verifyCalls = 0

  const makeReq = (username: string, password: string, ip = '203.0.113.10') =>
    new Request('http://localhost/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ username, password }),
    })

  const deps = {
    limiter,
    verifyCredentials: async (u: string, p: string) => {
      verifyCalls += 1
      return u.toLowerCase() === 'admin' && p === 'correct-pass'
    },
    createSession: (u: string) => `signed.${u}`,
    recordAudit: async (entry: { action: string; summary: string; meta?: Record<string, unknown> }) => {
      auditEvents.push(entry)
      return true
    },
  }

  for (let i = 0; i < 5; i++) {
    const res = await handleAdminLogin(makeReq(i % 2 === 0 ? 'Admin' : 'admin', 'wrong-pass'), deps)
    assert.equal(res.status, 401)
    assert.equal(res.headers.get('cache-control'), 'no-store')
  }
  assert.equal(verifyCalls, 5)
  assert.equal(auditEvents.filter((e) => e.action === 'auth.login_failed').length, 5)
  assert.ok(!JSON.stringify(auditEvents).includes('wrong-pass'))

  // 6th attempt even with CORRECT password must be blocked with 429 BEFORE verifyCredentials runs
  const lockedRes = await handleAdminLogin(makeReq('admin', 'correct-pass'), deps)
  assert.equal(lockedRes.status, 429)
  assert.equal(lockedRes.headers.get('cache-control'), 'no-store')
  const retryAfter = Number(lockedRes.headers.get('Retry-After'))
  assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 900)
  assert.equal(verifyCalls, 5)
  assert.equal(auditEvents.at(-1)?.action, 'auth.login_rate_limited')

  // Spam 5 junk usernames to force eviction past maxBuckets=3 -> locked bucket for admin must stay protected
  for (let i = 0; i < 5; i++) {
    const spamRes = await handleAdminLogin(makeReq(`junk-${i}`, 'bad', '203.0.113.10'), deps)
    assert.equal(spamRes.status, 401)
  }
  const stillLocked = await handleAdminLogin(makeReq('admin', 'correct-pass'), deps)
  assert.equal(stillLocked.status, 429)

  // Different IP can still attempt independently
  const otherIpRes = await handleAdminLogin(makeReq('admin', 'correct-pass', '198.51.100.9'), deps)
  assert.equal(otherIpRes.status, 200)

  // After 15m + 1ms, admin can sign in and counter resets
  nowMs += 15 * 60_000 + 1
  const okRes = await handleAdminLogin(makeReq('admin', 'correct-pass'), deps)
  assert.equal(okRes.status, 200)
  assert.ok(okRes.headers.get('set-cookie')?.includes('sonic_admin_session=signed.admin'))
  assert.equal(auditEvents.at(-1)?.action, 'auth.login_success')

  // Verify counter was reset (1 failure returns 401, not 429)
  const afterResetFail = await handleAdminLogin(makeReq('admin', 'wrong'), deps)
  assert.equal(afterResetFail.status, 401)

  // Malformed JSON returns 400
  const badJsonReq = new Request('http://localhost/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{bad',
  })
  const badJsonRes = await handleAdminLogin(badJsonReq, deps)
  assert.equal(badJsonRes.status, 400)
  assert.equal(badJsonRes.headers.get('cache-control'), 'no-store')
})

test('TC-MOA-4: audit log 2-layer redaction, fail-safety, and query clamping', async () => {
  const dirtyMeta: Record<string, unknown> = {
    password: 'pw',
    token: '123456:SECRET',
    secret: 'shh',
    cookie: 'sid=abc',
    chatId: '999999',
    mongodbUri: 'mongodb://u:p@host/db',
    phone: '0934995657',
    email: 'a@b.com',
    internalNote: 'Gọi riêng khách',
    body: { raw: true },
    nested: { a: 1 },
    arr: [1, 2],
    k1: 'v'.repeat(160),
    k2: 42,
    k3: true,
    k4: 'ok4',
    k5: 'ok5',
    k6: 'ok6',
    k7: 'ok7',
    k8: 'ok8',
    k9: 'ok9',
    k10: 'ok10',
    k11: 'ok11',
    k12: 'ok12',
    k13: 'ok13',
  }
  const cleanMeta = sanitizeAuditMeta(dirtyMeta)
  for (const forbidden of ['password', 'token', 'secret', 'cookie', 'chatId', 'mongodbUri', 'phone', 'email', 'internalNote', 'body', 'nested', 'arr']) {
    assert.equal(forbidden in cleanMeta, false, `Forbidden meta key leaked: ${forbidden}`)
  }
  assert.ok(Object.keys(cleanMeta).length <= 12)
  assert.ok(String(cleanMeta.k1).length <= 120)
  assert.equal(cleanMeta.k2, 42)
  assert.equal(cleanMeta.k3, true)

  const snakeCaseMeta = sanitizeAuditMeta({
    chat_id: '123',
    api_key: 'sk-1',
    internal_note: 'secret',
    mongodb_uri: 'x',
  })
  assert.deepEqual(snakeCaseMeta, {})

  const preservedEntry = buildAuditLogEntry({
    actor: 'admin',
    action: 'lead.update',
    targetType: 'lead',
    targetId: '69471234567890abcdef1234',
    summary: 'Cập nhật bài 2026-12-21 cho khách +84 934 995 657 và 0934.995.657',
  })
  assert.equal(preservedEntry.targetId, '69471234567890abcdef1234')
  assert.ok(preservedEntry.summary.includes('2026-12-21'), `ISO date mangled: ${preservedEntry.summary}`)
  assert.ok(!preservedEntry.summary.includes('+84 934 995 657'), `Intl phone leaked: ${preservedEntry.summary}`)
  assert.ok(!preservedEntry.summary.includes('0934.995.657'), `VN phone leaked: ${preservedEntry.summary}`)

  const entry = buildAuditLogEntry({
    actor: 'admin',
    action: 'lead.update',
    targetType: 'lead',
    targetId: '507f1f77bcf86cd799439011',
    summary: `Khách 0934.995.657 hung@example.com mongodb+srv://u:p@host/db 123456:ABCDEFGHIJKL ${'x'.repeat(260)}`,
    meta: dirtyMeta,
  })
  assert.ok(entry.summary.length <= 240)
  assert.ok(!entry.summary.includes('0934.995.657'))
  assert.ok(!entry.summary.includes('hung@example.com'))
  assert.ok(!entry.summary.includes('mongodb+srv://'))
  assert.ok(!entry.summary.includes('123456:ABCDEFGHIJKL'))

  // Fail-safe when Mongo unconfigured
  assert.equal(
    await recordAdminAuditLog(
      { actor: 'admin', action: 'lead.update', targetType: 'lead', summary: 'test' },
      { hasMongo: () => false },
    ),
    false,
  )

  // Fail-safe when Mongo insert throws
  assert.equal(
    await recordAdminAuditLog(
      { actor: 'admin', action: 'lead.update', targetType: 'lead', summary: 'test' },
      {
        hasMongo: () => true,
        insertEntry: async () => {
          throw new Error('DB down')
        },
      },
    ),
    false,
  )

  assert.deepEqual(parseAuditLogQuery(new URLSearchParams('limit=0')), { ok: true, limit: 1, action: undefined })
  assert.deepEqual(parseAuditLogQuery(new URLSearchParams('limit=999')), { ok: true, limit: 200, action: undefined })
  assert.deepEqual(parseAuditLogQuery(new URLSearchParams('')), { ok: true, limit: 50, action: undefined })
  assert.deepEqual(parseAuditLogQuery(new URLSearchParams('action=lead.update')), { ok: true, limit: 50, action: 'lead.update' })
  assert.equal(parseAuditLogQuery(new URLSearchParams('action=evil.drop')).ok, false)
})

test('TC-MOA-5: system health and Zalo test enforce zero secret leakage and 30s cooldown', async () => {
  const secretEnv = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://admin:TopSecretPass@10.0.0.5:27017/db',
    ZALO_BOT_TOKEN: '123456:SuperSecretTokenValueXYZ',
    ZALO_BOT_CHAT_ID: 'chat-secret-999',
    DEEPSEEK_API_KEY: 'sk-secret-deepseek-999',
    SESSION_SECRET: 'super-secret-session-999',
    NEXT_PUBLIC_CLARITY_ID: 'abc12345',
  }

  const healthy = await getSystemHealth({
    env: secretEnv,
    hasMongo: () => true,
    pingMongo: async () => 12,
  })
  assert.deepEqual(healthy.mongodb, { configured: true, ok: true, latencyMs: 12, errorCode: null })
  assert.deepEqual(healthy.zalo, { configured: true, valid: true, tokenConfigured: true, chatIdConfigured: true })
  assert.deepEqual(healthy.clarity, { configured: true, valid: true })
  assert.deepEqual(healthy.deepseek, { configured: true })
  assert.deepEqual(healthy.sessionSecret, { configured: true })

  const unhealthy = await getSystemHealth({
    env: { ...secretEnv, ZALO_BOT_TOKEN: 'bad-token', NEXT_PUBLIC_CLARITY_ID: 'x' },
    hasMongo: () => true,
    pingMongo: async () => {
      throw new Error('failed mongodb://admin:TopSecretPass@10.0.0.5:27017/db')
    },
  })
  assert.deepEqual(unhealthy.mongodb, { configured: true, ok: false, latencyMs: null, errorCode: 'PING_FAILED' })
  assert.equal(unhealthy.zalo.valid, false)
  assert.equal(unhealthy.clarity.valid, false)

  let nowMs = 1_000_000
  let sentCount = 0
  const sentTexts: string[] = []
  const audits: string[] = []
  const zaloLimiter = createZaloTestRateLimiter({ windowMs: 30_000, maxBuckets: 2, now: () => nowMs })

  const r1 = await runZaloHealthTest('admin', {
    env: secretEnv,
    now: () => nowMs,
    limiter: zaloLimiter,
    notifyZalo: async (payload) => {
      sentCount += 1
      sentTexts.push(payload.message || '')
      return { sent: true, messageId: 'm-1' }
    },
    recordAudit: async (entry) => {
      audits.push(entry.action)
      return true
    },
  })
  assert.equal(r1.status, 200)
  assert.deepEqual(r1.body, { ok: true, sent: true, messageId: 'm-1' })
  assert.ok(sentTexts[0].includes('KIỂM TRA HỆ THỐNG'))
  assert.deepEqual(audits, ['system.test_zalo'])

  nowMs += 5_000
  const r2 = await runZaloHealthTest('admin', {
    env: secretEnv,
    now: () => nowMs,
    limiter: zaloLimiter,
    notifyZalo: async () => {
      sentCount += 1
      return { sent: true }
    },
    recordAudit: async () => true,
  })
  assert.equal(r2.status, 429)
  assert.equal(r2.body.reason, 'rate_limited')
  assert.ok((r2.retryAfter ?? 0) > 0)
  assert.equal(sentCount, 1)

  nowMs += 26_000
  const r3 = await runZaloHealthTest('admin', {
    env: secretEnv,
    now: () => nowMs,
    limiter: zaloLimiter,
    notifyZalo: async () => {
      sentCount += 1
      return { sent: true, messageId: 'm-2' }
    },
    recordAudit: async () => true,
  })
  assert.equal(r3.status, 200)
  assert.equal(sentCount, 2)

  // Verify bounded maxBuckets=2 eviction
  await runZaloHealthTest('admin-2', { env: secretEnv, now: () => nowMs, limiter: zaloLimiter, notifyZalo: async () => ({ sent: true }), recordAudit: async () => true })
  await runZaloHealthTest('admin-3', { env: secretEnv, now: () => nowMs, limiter: zaloLimiter, notifyZalo: async () => ({ sent: true }), recordAudit: async () => true })
  assert.ok(zaloLimiter.size() <= 2, `Expected bounded zaloLimiter size <= 2, got ${zaloLimiter.size()}`)

  const serialized = JSON.stringify({ healthy, unhealthy, r1, r2, r3 })
  for (const leak of ['SuperSecretTokenValueXYZ', 'chat-secret-999', 'sk-secret-deepseek-999', 'super-secret-session-999', 'TopSecretPass', '10.0.0.5']) {
    assert.ok(!serialized.includes(leak), `Health response leaked secret substring: ${leak}`)
  }
})

test('TC-MOA-6: navigation, legacy mock cleanup, ARIA role=group, dialog busy state, and theme API preservation', () => {
  const navHrefs = [
    '/admin',
    '/admin/seo/dashboard',
    '/admin/contacts',
    '/admin/products',
    '/admin/categories',
    '/admin/brands',
    '/admin/posts',
    '/admin/social-posts',
    '/admin/seo/strategy',
    '/admin/seo',
    '/admin/assistant',
    '/admin/audit-logs',
    '/admin/settings',
  ]
  assert.equal(resolveAdminBreadcrumb('/admin/audit-logs'), 'Nhật ký hoạt động')
  assert.equal(isAdminNavActive('/admin/audit-logs', '/admin/audit-logs', navHrefs), true)
  assert.equal(existsSync(path.join(process.cwd(), 'src/app/api/admin/theme/route.ts')), true)

  for (const rel of ['src/app/admin/orders/page.tsx', 'src/app/admin/homepage/page.tsx', 'src/app/admin/theme/page.tsx']) {
    const content = readSource(rel)
    for (const forbidden of ['mockOrders', 'setTimeout', 'framer-motion', 'dark:', '#0d0d0d', '#111111', '#d4af37']) {
      assert.ok(!content.includes(forbidden), `${rel} must not contain "${forbidden}"`)
    }
  }

  for (const rel of [
    'src/components/admin/AdminContactsManager.tsx',
    'src/components/admin/AdminPostsManager.tsx',
    'src/components/admin/AdminSocialPostsManager.tsx',
  ]) {
    const content = readSource(rel)
    assert.ok(!content.includes('role="tablist"'), `${rel} must not use role="tablist"`)
    assert.ok(content.includes('role="group"'), `${rel} must use role="group"`)
    assert.ok(content.includes('aria-pressed='), `${rel} must expose aria-pressed on filter pills`)
  }

  const graphPanel = readSource('src/components/admin/assistant/AssistantGraphPanel.tsx')
  const graphFetchIdx = graphPanel.indexOf("fetch('/api/admin/assistant/graph'")
  const graphCloseIdx = graphPanel.indexOf('setConfirmRebuild(false)', graphFetchIdx)
  assert.ok(graphFetchIdx !== -1 && graphCloseIdx > graphFetchIdx, 'AssistantGraphPanel must close confirmRebuild after fetch resolves')

  const knowledgePanel = readSource('src/components/admin/assistant/KnowledgeResourcePanel.tsx')
  const runActionIdx = knowledgePanel.indexOf('async function runAction(')
  const runActionBody = knowledgePanel.slice(runActionIdx, knowledgePanel.indexOf('async function restore('))
  assert.ok(
    runActionBody.indexOf('await fetch(') < runActionBody.indexOf('setArchiveTarget(null)'),
    'KnowledgeResourcePanel runAction must close archiveTarget after await fetch',
  )
  const restoreIdx = knowledgePanel.indexOf('async function restore(')
  const restoreBody = knowledgePanel.slice(restoreIdx, knowledgePanel.indexOf('async function extractSuggestions('))
  assert.ok(
    restoreBody.indexOf('setSaving(true)') !== -1 &&
      restoreBody.indexOf('setSaving(true)') < restoreBody.indexOf('await fetch(') &&
      restoreBody.indexOf('await fetch(') < restoreBody.indexOf('setRestoreTarget(null)'),
    'KnowledgeResourcePanel restore must set saving=true before fetch and close restoreTarget after fetch',
  )
})
