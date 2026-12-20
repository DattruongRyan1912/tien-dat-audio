import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  formatLeadNotificationMessage,
  MAX_ZALO_TEXT_LENGTH,
  notifyNewLeadViaZalo,
  validateZaloBotToken,
  validateZaloChatId,
} from '../src/lib/zalo-lead-notifier'
import {
  createContactRateLimiter,
  getContactClientKey,
  handleContactSubmission,
  isHoneypotTriggered,
  normalizeContactPhone,
} from '../src/lib/contact-guard'
import { POST } from '../src/app/api/contact/route'

const SYNTHETIC_TOKEN = '123456789:SYNTHETIC_SECRET_TOKEN_XYZ987'
const SYNTHETIC_CHAT_ID = 'synthetic.chat_42'
const SAMPLE_RELEASE_SHA = '2222222222222222222222222222222222222222'

function readSource(relPath: string) {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function extractWorkflowStepRun(workflowText: string, stepName: string): { envBlock: string; runScript: string } {
  const marker = `      - name: ${stepName}`
  const start = workflowText.indexOf(marker)
  assert.ok(start !== -1, `Missing workflow step: ${stepName}`)
  const after = workflowText.slice(start + marker.length)
  const nextStepIdx = after.indexOf('\n      - name:')
  const stepBlock = nextStepIdx === -1 ? after : after.slice(0, nextStepIdx)

  const envStart = stepBlock.indexOf('\n        env:')
  const runStart = stepBlock.indexOf('\n        run: |')
  assert.ok(envStart !== -1, `Step "${stepName}" must declare an env: block`)
  assert.ok(runStart !== -1, `Step "${stepName}" must declare a run: | block`)

  const envBlock = stepBlock.slice(envStart, runStart)
  const rawRunLines = stepBlock.slice(runStart + '\n        run: |'.length + 1).split('\n')
  const runLines: string[] = []
  for (const line of rawRunLines) {
    if (line === '' || line.startsWith('          ')) {
      runLines.push(line.startsWith('          ') ? line.slice(10) : '')
    } else {
      break
    }
  }
  return { envBlock, runScript: runLines.join('\n') }
}

function makeWorkflowStubEnv(tmpDir: string, token: string, chatId: string) {
  const binDir = path.join(tmpDir, 'bin')
  const sshDir = path.join(tmpDir, '.ssh')
  const argsFile = path.join(tmpDir, 'ssh-args.txt')
  const stdinFile = path.join(tmpDir, 'ssh-stdin.txt')
  const calledFile = path.join(tmpDir, 'ssh-called.flag')
  mkdirSync(binDir, { recursive: true })
  mkdirSync(sshDir, { recursive: true })
  writeFileSync(path.join(sshDir, 'tiendataudio_deploy'), 'stub\n')
  writeFileSync(path.join(sshDir, 'known_hosts'), 'stub\n')
  const sshStub = path.join(binDir, 'ssh')
  writeFileSync(
    sshStub,
    `#!/usr/bin/env bash
set -euo pipefail
touch "${calledFile}"
printf '%s\n' "$@" > "${argsFile}"
cat > "${stdinFile}"
`,
  )
  chmodSync(sshStub, 0o755)
  return {
    env: {
      ...process.env,
      HOME: tmpDir,
      PATH: `${binDir}:${process.env.PATH || ''}`,
      VPS_HOST: 'example.invalid',
      VPS_PORT: '2222',
      VPS_USER: 'tda-deploy',
      ZALO_BOT_TOKEN: token,
      ZALO_BOT_CHAT_ID: chatId,
    },
    argsFile,
    stdinFile,
    calledFile,
  }
}

function setupReleaseSandbox(tmpDir: string, releaseSha: string) {
  const appRoot = path.join(tmpDir, 'app')
  const releaseDir = path.join(appRoot, 'releases', releaseSha)
  const sharedDir = path.join(appRoot, 'shared')
  const binDir = path.join(tmpDir, 'bin')
  const envFile = path.join(tmpDir, 'tiendataudio.env')
  const zaloEnvFile = path.join(sharedDir, 'runtime-zalo.env')
  mkdirSync(releaseDir, { recursive: true })
  mkdirSync(sharedDir, { recursive: true })
  mkdirSync(binDir, { recursive: true })
  writeFileSync(path.join(releaseDir, 'package-lock.json'), '{}\n')
  writeFileSync(envFile, 'MONGODB_URI=mongodb://127.0.0.1:27017\n')
  const flockStub = path.join(binDir, 'flock')
  writeFileSync(flockStub, '#!/usr/bin/env bash\nexit 1\n')
  chmodSync(flockStub, 0o755)
  return {
    appRoot,
    envFile,
    zaloEnvFile,
    env: {
      ...process.env,
      APP_ROOT: appRoot,
      ENV_FILE: envFile,
      ZALO_ENV_FILE: zaloEnvFile,
      PATH: `${binDir}:${process.env.PATH || ''}`,
    },
  }
}

test('TC-ZLN-1: validates Zalo bot token/chatId and formats actionable lead notification message', () => {
  assert.equal(validateZaloBotToken('123456789:abcDEF_0123456789-xyz'), '123456789:abcDEF_0123456789-xyz')
  assert.equal(validateZaloBotToken('1234:abcdefghij'), '1234:abcdefghij')
  assert.equal(validateZaloBotToken(`${'9'.repeat(32)}:${'A'.repeat(160)}`), `${'9'.repeat(32)}:${'A'.repeat(160)}`)
  assert.equal(validateZaloBotToken('  123456:abcDEF123456  '), '123456:abcDEF123456')

  assert.equal(validateZaloChatId('abc.xyz'), 'abc.xyz')
  assert.equal(validateZaloChatId('chat_id_123456789'), 'chat_id_123456789')
  assert.equal(validateZaloChatId('246845883529197922'), '246845883529197922')
  assert.equal(validateZaloChatId('-100123456789'), '-100123456789')
  assert.equal(validateZaloChatId('a'), 'a')
  assert.equal(validateZaloChatId(`-${'a'.repeat(127)}`), `-${'a'.repeat(127)}`)

  const sampleLead = {
    id: '507f1f77bcf86cd799439011',
    name: 'Nguyễn Tuấn Hùng',
    phone: '0912429688',
    email: 'hung@example.com',
    interest: 'Dàn karaoke gia đình',
    budget: '20 - 30 triệu',
    message: 'Em muốn được tư vấn lắp đặt phòng 25m2.',
    source: 'product-page',
    createdAt: '2026-12-20T17:00:00.000Z',
    attribution: { landingPath: '/san-pham/arf-x12pro' },
  }

  const normalMsg = formatLeadNotificationMessage(sampleLead, {
    isDuplicatePhone: false,
    siteUrl: 'https://tiendataudioquangngai.id.vn',
  })
  assert.ok(normalMsg.length >= 1 && normalMsg.length <= MAX_ZALO_TEXT_LENGTH)
  assert.ok(normalMsg.includes('Nguyễn Tuấn Hùng'))
  assert.ok(normalMsg.includes('0912429688'))
  assert.ok(normalMsg.includes('tel:0912429688'))
  assert.ok(normalMsg.includes('https://zalo.me/0912429688'))
  assert.ok(normalMsg.includes('https://tiendataudioquangngai.id.vn/admin/contacts'))
  assert.ok(normalMsg.includes('Dàn karaoke gia đình'))
  assert.ok(normalMsg.includes('20 - 30 triệu'))
  assert.ok(normalMsg.includes('Em muốn được tư vấn lắp đặt phòng 25m2.'))
  assert.ok(!/CẢNH BÁO|7 ngày/i.test(normalMsg))

  const dupMsg = formatLeadNotificationMessage(sampleLead, {
    isDuplicatePhone: true,
    siteUrl: 'https://tiendataudioquangngai.id.vn',
  })
  assert.match(dupMsg, /CẢNH BÁO.*7 ngày|7 ngày.*CẢNH BÁO/i)
})

test('TC-ZLN-2: caps message <= 2000 safely, keeps admin footer, strips control chars, and rejects invalid ids/tokens', () => {
  const formatted = formatLeadNotificationMessage(
    {
      id: '507f1f77bcf86cd799439012',
      name: `a${'🎵'.repeat(60)}`,
      phone: '0934.995-657',
      message: `a${'🎵'.repeat(1100)}`,
      source: 'contact-page',
      createdAt: '2026-12-20T17:00:00.000Z',
    },
    { isDuplicatePhone: true, siteUrl: 'javascript:alert(1)' },
  )

  assert.ok(formatted.length >= 1 && formatted.length <= MAX_ZALO_TEXT_LENGTH)
  assert.equal(formatted.isWellFormed(), true, 'Message must never contain lone UTF-16 surrogates anywhere')
  assert.ok(formatted.includes('...'), 'Truncated message must include ellipsis indicator')
  assert.ok(formatted.includes('tel:0934995657'))
  assert.ok(formatted.includes('https://zalo.me/0934995657'))
  assert.ok(formatted.includes('https://tiendataudioquangngai.id.vn/admin/contacts'), 'Footer URL must survive truncation')

  const sanitizedHeader = formatLeadNotificationMessage(
    {
      id: '507f1f77bcf86cd799439015',
      name: 'Nguyễn\r\nFakeHeader:\x00Test',
      phone: '0934995657',
      source: 'contact-page',
    },
    { isDuplicatePhone: false, siteUrl: 'https://tiendataudioquangngai.id.vn' },
  )
  assert.ok(!sanitizedHeader.includes('\x00') && !sanitizedHeader.includes('\r'))
  assert.ok(sanitizedHeader.includes('Nguyễn FakeHeader: Test') || sanitizedHeader.includes('Nguyễn FakeHeader:Test'))

  const badTokens: unknown[] = [
    '',
    '   ',
    null,
    undefined,
    '123:abcdefghij',
    '1234:short',
    '123456789:abc/def/123456',
    '123456789:abc?x=123456',
    '123456789:abc#123456789',
    '123456789:abcDEF123456\n',
    '123456789:abc$(id)1234',
    '123456789:éééééééééé',
  ]
  for (const tok of badTokens) {
    assert.equal(validateZaloBotToken(tok), '', `Expected empty token for ${JSON.stringify(tok)}`)
  }

  const badChats: unknown[] = [
    '',
    '   ',
    '.',
    '..',
    '---',
    'abc def',
    'abc/def',
    'abc;id',
    'abc$(id)',
    'abc\nEVIL=1',
    'a'.repeat(129),
    'ééé',
  ]
  for (const id of badChats) {
    assert.equal(validateZaloChatId(id), '', `Expected empty chatId for ${JSON.stringify(id)}`)
  }
})

test('TC-ZLN-3: notifyNewLeadViaZalo handles success, unconfigured, invalid config, HTTP/API errors, timeout, and redacts secrets', async () => {
  const sampleLead = {
    id: '507f1f77bcf86cd799439013',
    name: 'Liên Nguyễn',
    phone: '0912938686',
    message: 'Em muốn được tư vấn.',
    source: 'contact-page',
    createdAt: '2026-12-20T17:00:00.000Z',
  }

  const warnCalls: string[] = []
  const errorCalls: string[] = []
  const logger = {
    warn: (...args: unknown[]) => warnCalls.push(args.map(String).join(' ')),
    error: (...args: unknown[]) => errorCalls.push(args.map(String).join(' ')),
  }
  const results: unknown[] = []

  // 1. Success
  let capturedUrl = ''
  let capturedInit: RequestInit | undefined
  const okRes = await notifyNewLeadViaZalo(sampleLead, {
    token: SYNTHETIC_TOKEN,
    chatId: SYNTHETIC_CHAT_ID,
    siteUrl: 'https://tiendataudioquangngai.id.vn',
    logger,
    fetchImpl: async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true, result: { message_id: 'msg-1', date: 1734700000 } }), { status: 200 })
    },
  })
  results.push(okRes)
  assert.deepEqual(okRes, { sent: true, messageId: 'msg-1' })
  assert.equal(capturedUrl, `https://bot-api.zaloplatforms.com/bot${SYNTHETIC_TOKEN}/sendMessage`)
  assert.equal(capturedInit?.method, 'POST')
  assert.ok(capturedInit?.signal instanceof AbortSignal)
  const sentBody = JSON.parse(String(capturedInit?.body)) as Record<string, unknown>
  assert.deepEqual(Object.keys(sentBody).sort(), ['chat_id', 'text'])
  assert.equal(sentBody.chat_id, SYNTHETIC_CHAT_ID)

  // 2. Unconfigured
  let fetchCalled = false
  const noneRes = await notifyNewLeadViaZalo(sampleLead, {
    token: '',
    chatId: '',
    logger,
    fetchImpl: async () => { fetchCalled = true; return new Response('{}') },
  })
  results.push(noneRes)
  assert.equal(fetchCalled, false)
  assert.deepEqual(noneRes, { sent: false, skipped: true, reason: 'not_configured' })
  assert.equal(errorCalls.length, 0)

  // 3. Half-configured & malformed
  for (const cfg of [
    { token: SYNTHETIC_TOKEN, chatId: '' },
    { token: '', chatId: SYNTHETIC_CHAT_ID },
    { token: 'bad-token', chatId: SYNTHETIC_CHAT_ID },
    { token: SYNTHETIC_TOKEN, chatId: 'bad chat id' },
  ]) {
    const r = await notifyNewLeadViaZalo(sampleLead, {
      ...cfg,
      logger,
      fetchImpl: async () => { fetchCalled = true; return new Response('{}') },
    })
    results.push(r)
    assert.equal(fetchCalled, false)
    assert.deepEqual(r, { sent: false, skipped: true, reason: 'invalid_config' })
  }

  // 4. HTTP 500 & 401
  for (const status of [500, 401]) {
    const r = await notifyNewLeadViaZalo(sampleLead, {
      token: SYNTHETIC_TOKEN,
      chatId: SYNTHETIC_CHAT_ID,
      logger,
      fetchImpl: async () => new Response('error', { status }),
    })
    results.push(r)
    assert.deepEqual(r, { sent: false, skipped: false, reason: 'http_error', status })
  }

  // 5. HTTP 200 with ok: false
  const apiErrRes = await notifyNewLeadViaZalo(sampleLead, {
    token: SYNTHETIC_TOKEN,
    chatId: SYNTHETIC_CHAT_ID,
    logger,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request' }), { status: 200 }),
  })
  results.push(apiErrRes)
  assert.deepEqual(apiErrRes, { sent: false, skipped: false, reason: 'api_error', status: 200, errorCode: 400 })

  // 6. HTTP 200 non-JSON
  const invalidJsonRes = await notifyNewLeadViaZalo(sampleLead, {
    token: SYNTHETIC_TOKEN,
    chatId: SYNTHETIC_CHAT_ID,
    logger,
    fetchImpl: async () => new Response('<html>err</html>', { status: 200 }),
  })
  results.push(invalidJsonRes)
  assert.deepEqual(invalidJsonRes, { sent: false, skipped: false, reason: 'invalid_response', status: 200 })

  // 7. Timeout & network error leaking token in message
  const timeoutRes = await notifyNewLeadViaZalo(sampleLead, {
    token: SYNTHETIC_TOKEN,
    chatId: SYNTHETIC_CHAT_ID,
    logger,
    fetchImpl: async () => { throw new DOMException('aborted', 'TimeoutError') },
  })
  results.push(timeoutRes)
  assert.deepEqual(timeoutRes, { sent: false, skipped: false, reason: 'timeout' })

  const netErrRes = await notifyNewLeadViaZalo(sampleLead, {
    token: SYNTHETIC_TOKEN,
    chatId: SYNTHETIC_CHAT_ID,
    logger,
    fetchImpl: async () => {
      throw new TypeError(`fetch failed: https://bot-api.zaloplatforms.com/bot${SYNTHETIC_TOKEN}/sendMessage`)
    },
  })
  results.push(netErrRes)
  assert.deepEqual(netErrRes, { sent: false, skipped: false, reason: 'network_error' })

  // Strict zero secret leakage across all logs and return values
  const combined = [...warnCalls, ...errorCalls, JSON.stringify(results)].join('\n')
  assert.ok(!combined.includes('SYNTHETIC_SECRET_TOKEN_XYZ987'), 'Secret token leaked!')
  assert.ok(!combined.includes('synthetic.chat_42'), 'Chat ID leaked!')
  assert.ok(!combined.includes('bot123456789:'), 'Bot URL leaked!')
})

test('TC-ZLN-4: contact guard handles rate limit, eviction, IP key hashing, honeypot, and phone normalization', () => {
  let fakeNow = 1_700_000_000_000
  const limiter = createContactRateLimiter({ windowMs: 10 * 60 * 1000, maxRequests: 5, maxBuckets: 3, now: () => fakeNow })

  for (let i = 0; i < 5; i += 1) {
    assert.deepEqual(limiter.consume('ip-1'), { allowed: true, retryAfter: 0 })
  }
  fakeNow += 1000
  const blocked = limiter.consume('ip-1')
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.retryAfter >= 1 && blocked.retryAfter <= 600)

  // Window reset
  fakeNow += 10 * 60 * 1000
  assert.deepEqual(limiter.consume('ip-1'), { allowed: true, retryAfter: 0 })

  // Bounded bucket eviction
  limiter.consume('a')
  limiter.consume('b')
  limiter.consume('c')
  limiter.consume('d')
  assert.ok(limiter.size() <= 3, `Expected bounded bucket map <= 3, got ${limiter.size()}`)

  // Client IP hashing
  const cfReq = new Request('http://localhost/api/contact', {
    headers: { 'cf-connecting-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.2, 10.0.0.1' },
  })
  const xffReq = new Request('http://localhost/api/contact', {
    headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
  })
  const unkReq = new Request('http://localhost/api/contact')
  const cfKey = getContactClientKey(cfReq)
  const xffKey = getContactClientKey(xffReq)
  const unkKey = getContactClientKey(unkReq)
  assert.match(cfKey, /^[0-9a-f]{64}$/)
  assert.equal(cfKey, xffKey)
  assert.notEqual(cfKey, unkKey)
  assert.ok(!cfKey.includes('203.0.113.10'))

  // Honeypot
  assert.equal(isHoneypotTriggered({}), false)
  assert.equal(isHoneypotTriggered({ website: '' }), false)
  assert.equal(isHoneypotTriggered({ website: '   ' }), false)
  assert.equal(isHoneypotTriggered({ website: null }), false)
  assert.equal(isHoneypotTriggered({ website: 'https://spam.example' }), true)
  assert.equal(isHoneypotTriggered({ website: 'x' }), true)

  // Phone normalization
  assert.equal(normalizeContactPhone('0934 995 657'), '0934995657')
  assert.equal(normalizeContactPhone('0934.995-657'), '0934995657')
  assert.equal(normalizeContactPhone('0912abc688'), '0912abc688')
})

test('TC-ZLN-5: handleContactSubmission and POST /api/contact enforce guards and isolate notification errors', async () => {
  const savedLead = {
    id: '507f1f77bcf86cd799439099',
    name: 'Nguyễn Văn A',
    phone: '0912429688',
    status: 'new',
    createdAt: '2026-12-20T17:00:00.000Z',
    updatedAt: '2026-12-20T17:00:00.000Z',
  }

  // 1. Happy path + duplicate detection
  let dupArgs: unknown[] = []
  let notifiedWith: { isDuplicatePhone?: boolean } | undefined
  const okRes = await handleContactSubmission(
    new Request('http://localhost/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
      body: JSON.stringify({ name: 'Nguyễn Văn A', phone: '0912 429 688', message: 'Cần tư vấn', website: '' }),
    }),
    {
      hasMongoConfig: () => true,
      consumeRateLimit: () => ({ allowed: true, retryAfter: 0 }),
      createLead: async (input) => {
        assert.equal(input.phone, '0912429688')
        return { ...savedLead, ...input }
      },
      hasRecentLeadByPhone: async (...args) => {
        dupArgs = args
        return true
      },
      notifyNewLead: async (_lead, opts) => {
        notifiedWith = opts
        return { sent: true, messageId: 'm-1' }
      },
    },
  )
  assert.equal(okRes.status, 201)
  assert.equal(okRes.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await okRes.json(), { success: true, id: savedLead.id })
  assert.deepEqual(dupArgs, ['0912429688', savedLead.id, 7])
  assert.equal(notifiedWith?.isDuplicatePhone, true)

  // 2. Fail-safe isolation when dup check or notify throws
  let failSafeNotified = false
  const isolatedRes = await handleContactSubmission(
    new Request('http://localhost/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Nguyễn Văn B', phone: '0912429688' }),
    }),
    {
      hasMongoConfig: () => true,
      consumeRateLimit: () => ({ allowed: true, retryAfter: 0 }),
      createLead: async (input) => ({ ...savedLead, ...input }),
      hasRecentLeadByPhone: async () => { throw new Error('mongo hiccup') },
      notifyNewLead: async (_lead, opts) => {
        assert.equal(opts?.isDuplicatePhone, false)
        failSafeNotified = true
        throw new Error('zalo down')
      },
    },
  )
  assert.equal(failSafeNotified, true)
  assert.equal(isolatedRes.status, 201)
  assert.deepEqual(await isolatedRes.json(), { success: true, id: savedLead.id })

  // 3. Direct POST: Honeypot decoy returns 201 even when MONGODB_URI is empty
  const prevMongo = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const decoyRes = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.50' },
        body: JSON.stringify({ name: 'Spam Bot', phone: '0912345678', website: 'https://bot.spam' }),
      }),
    )
    assert.equal(decoyRes.status, 201)
    const decoyJson = await decoyRes.json() as { success: boolean; id: string }
    assert.equal(decoyJson.success, true)
    assert.match(decoyJson.id, /^[0-9a-f]{24}$/)

    // 4. Payload too large (header and raw UTF-8 body without header)
    const hugeHeaderRes = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': '12001', 'cf-connecting-ip': '203.0.113.51' },
        body: '{}',
      }),
    )
    assert.equal(hugeHeaderRes.status, 413)

    const hugeBodyRes = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.52' },
        body: JSON.stringify({ message: 'a'.repeat(12_050) }),
      }),
    )
    assert.equal(hugeBodyRes.status, 413)

    // 5. Malformed JSON / non-object JSON
    for (const raw of ['{bad', 'null', '[]', '"str"']) {
      const r = await POST(
        new Request('http://localhost/api/contact', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': `203.0.113.${60 + raw.length}` },
          body: raw,
        }),
      )
      assert.equal(r.status, 400, `Expected 400 for body=${raw}`)
    }

    // 6. Invalid fields
    for (const body of [
      { name: 'A', phone: '0912345678' },
      { name: 'Test User', phone: '0912abc688' },
      { name: 'Test User', phone: '1234567890' },
      { name: 'Test User', phone: '0912345678', email: 'not-email' },
    ]) {
      const r = await POST(
        new Request('http://localhost/api/contact', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.70' },
          body: JSON.stringify(body),
        }),
      )
      assert.equal(r.status, 400, `Expected 400 for ${JSON.stringify(body)}`)
    }

    // 7. Rate limit 429 on 6th request from same IP
    const rlIp = '203.0.113.88'
    for (let i = 0; i < 5; i += 1) {
      const r = await POST(
        new Request('http://localhost/api/contact', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': rlIp },
          body: JSON.stringify({ name: 'Bot', phone: '0912345678', website: 'spam' }),
        }),
      )
      assert.equal(r.status, 201)
    }
    const rlRes = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': rlIp },
        body: JSON.stringify({ name: 'Bot', phone: '0912345678', website: 'spam' }),
      }),
    )
    assert.equal(rlRes.status, 429)
    assert.ok(Number(rlRes.headers.get('retry-after')) >= 1)

    // 8. Missing MongoDB returns 503 for real submission
    const noDbRes = await POST(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99' },
        body: JSON.stringify({ name: 'Khách Thật', phone: '0934 995 657' }),
      }),
    )
    assert.equal(noDbRes.status, 503)
  } finally {
    if (prevMongo === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevMongo
  }
})

test('TC-ZLN-6: static security contracts for form, repository, env example, and route exports', () => {
  const form = readSource('src/components/sonic/SonicContactForm.tsx')
  assert.ok(form.includes('name="website"'))
  assert.ok(form.includes('tabIndex={-1}'))
  assert.ok(form.includes('autoComplete="off"'))
  assert.ok(form.includes('aria-hidden="true"'))
  assert.ok(form.includes('sr-only'))
  assert.ok(!form.includes('ZALO_BOT_TOKEN') && !form.includes('ZALO_BOT_CHAT_ID'))

  const repo = readSource('src/lib/admin-repository.ts')
  assert.ok(repo.includes('export async function hasRecentLeadByPhone'))
  assert.ok(repo.includes('toISOString()'))
  assert.ok(repo.includes('ObjectId.isValid'))
  assert.ok(repo.includes('projection: { _id: 1 }'))

  const envExample = readSource('.env.example')
  assert.match(envExample, /^ZALO_BOT_TOKEN=$/m)
  assert.match(envExample, /^ZALO_BOT_CHAT_ID=$/m)
  assert.doesNotMatch(envExample, /NEXT_PUBLIC_ZALO_/)

  const route = readSource('src/app/api/contact/route.ts')
  const exports = route.match(/export\s+(?:const|async\s+function|function)\s+\w+/g) || []
  assert.deepEqual(exports.sort(), ['export async function POST', 'export const runtime'])
})

test('TC-ZLN-7: deploy.yml and deploy-release.sh safely configure runtime-zalo.env without sourcing during build', () => {
  const workflow = readSource('.github/workflows/deploy.yml')
  const deployScript = readSource('deploy/scripts/deploy-release.sh')

  const syntaxCheck = spawnSync('bash', ['-n', 'deploy/scripts/deploy-release.sh'], { encoding: 'utf8' })
  assert.equal(syntaxCheck.status, 0, `deploy-release.sh syntax error: ${syntaxCheck.stderr}`)

  const aiIdx = workflow.indexOf('- name: Configure private AI runtime')
  const analyticsIdx = workflow.indexOf('- name: Configure public analytics runtime')
  const zaloIdx = workflow.indexOf('- name: Configure private Zalo bot runtime')
  const activateIdx = workflow.indexOf('- name: Activate and verify release')
  assert.ok(aiIdx !== -1 && analyticsIdx > aiIdx && zaloIdx > analyticsIdx && activateIdx > zaloIdx)

  const { envBlock, runScript } = extractWorkflowStepRun(workflow, 'Configure private Zalo bot runtime')
  assert.ok(envBlock.includes('ZALO_BOT_TOKEN: ${{ secrets.ZALO_BOT_TOKEN }}'))
  assert.ok(envBlock.includes('ZALO_BOT_CHAT_ID: ${{ secrets.ZALO_BOT_CHAT_ID }}'))
  assert.ok(!runScript.includes('${{'))

  for (const [tok, cid] of [
    ['123456789:abcDEF_1234567890', 'abc.xyz'],
    ['', ''],
  ] as const) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-zalo-wf-'))
    try {
      const stub = makeWorkflowStubEnv(tmpDir, tok, cid)
      const res = spawnSync('bash', ['-eo', 'pipefail', '-c', runScript], { env: stub.env, encoding: 'utf8' })
      assert.equal(res.status, 0, `Expected exit 0: ${res.stderr}`)
      assert.equal(existsSync(stub.calledFile), true)
      const sshArgs = readFileSync(stub.argsFile, 'utf8')
      assert.ok(sshArgs.includes('BatchMode=yes'))
      assert.ok(sshArgs.includes('IdentitiesOnly=yes'))
      assert.ok(sshArgs.includes('StrictHostKeyChecking=yes'))
      assert.ok(sshArgs.includes('set -eu; umask 077;'))
      assert.ok(sshArgs.includes('runtime_file=/srv/tiendataudio/shared/runtime-zalo.env'))
      assert.ok(sshArgs.includes('chmod 0600'))
      assert.ok(sshArgs.includes('mv -f'))
      assert.equal(readFileSync(stub.stdinFile, 'utf8'), `ZALO_BOT_TOKEN=${tok}\nZALO_BOT_CHAT_ID=${cid}\n`)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  assert.ok(deployScript.includes('ZALO_ENV_FILE="${ZALO_ENV_FILE:-$APP_ROOT/shared/runtime-zalo.env}"'))
  const writeEnvFn = deployScript.slice(deployScript.indexOf('write_release_env()'), deployScript.indexOf('\nreceipt()'))
  assert.ok(writeEnvFn.indexOf('ZALO_ENV_FILE') > writeEnvFn.indexOf('ANALYTICS_ENV_FILE'))
  assert.ok(writeEnvFn.slice(writeEnvFn.indexOf('ANALYTICS_ENV_FILE')).includes("printf '\\n'"))

  const sourceBlock = deployScript.slice(deployScript.indexOf('set -a'), deployScript.indexOf('set +a'))
  assert.ok(!sourceBlock.includes('ZALO_ENV_FILE'), 'Must NOT source ZALO_ENV_FILE during npm run build')
})

test('TC-ZLN-8: deploy-release.sh accepts missing, 0-byte, empty override, and valid boundary Zalo env files', () => {
  const cases: Array<{ label: string; content: string | null }> = [
    { label: 'missing file', content: null },
    { label: '0-byte file', content: '' },
    { label: 'explicit empty overrides', content: 'ZALO_BOT_TOKEN=\nZALO_BOT_CHAT_ID=\n' },
    { label: 'min boundary pair', content: 'ZALO_BOT_TOKEN=1234:abcdefghij\nZALO_BOT_CHAT_ID=a\n' },
    { label: 'max boundary pair', content: `ZALO_BOT_TOKEN=${'9'.repeat(32)}:${'A'.repeat(160)}\nZALO_BOT_CHAT_ID=-${'a'.repeat(127)}\n` },
    { label: 'negative group chat id', content: 'ZALO_BOT_TOKEN=123456789:abcDEF_123456\nZALO_BOT_CHAT_ID=-100123456789\n' },
  ]

  for (const tc of cases) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-zalo-edge-'))
    try {
      const sandbox = setupReleaseSandbox(tmpDir, SAMPLE_RELEASE_SHA)
      if (tc.content !== null) writeFileSync(sandbox.zaloEnvFile, tc.content)
      const res = spawnSync('bash', ['deploy/scripts/deploy-release.sh', SAMPLE_RELEASE_SHA, 'tester', 'unknown'], {
        env: sandbox.env,
        encoding: 'utf8',
      })
      assert.equal(res.status, 3, `Expected flock exit 3 for ${tc.label}, got ${res.status}: ${res.stderr}`)
      assert.ok(res.stderr.includes('Another deployment is already running.'))
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }
})

test('TC-ZLN-9: deploy.yml and deploy-release.sh fail closed on half-config, injection, symlinks, and CRLF without echoing secrets', () => {
  const workflow = readSource('.github/workflows/deploy.yml')
  const { runScript } = extractWorkflowStepRun(workflow, 'Configure private Zalo bot runtime')

  const badPairs: Array<[string, string]> = [
    [SYNTHETIC_TOKEN, ''],
    ['', SYNTHETIC_CHAT_ID],
    ['123456789:abc$(id)1234', SYNTHETIC_CHAT_ID],
    ['123456789:abc;echo PWNED', SYNTHETIC_CHAT_ID],
    ['123456789:abc\nEVIL=1', SYNTHETIC_CHAT_ID],
    ['123456789:abc/../123456', SYNTHETIC_CHAT_ID],
    ['123456789:éééééééééé', SYNTHETIC_CHAT_ID],
    ['1234:short', SYNTHETIC_CHAT_ID],
    [SYNTHETIC_TOKEN, 'bad chat id'],
    [SYNTHETIC_TOKEN, 'abc$(id)'],
    [SYNTHETIC_TOKEN, 'ééé'],
    [SYNTHETIC_TOKEN, 'a'.repeat(129)],
  ]

  for (const [tok, cid] of badPairs) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-zalo-badwf-'))
    try {
      const stub = makeWorkflowStubEnv(tmpDir, tok, cid)
      const res = spawnSync('bash', ['-eo', 'pipefail', '-c', runScript], { env: stub.env, encoding: 'utf8' })
      assert.notEqual(res.status, 0, 'Expected non-zero exit for invalid/half Zalo config')
      assert.equal(existsSync(stub.calledFile), false, 'ssh must NOT be called for invalid/half config')
      const out = `${res.stdout}\n${res.stderr}`
      assert.ok(!out.includes('SYNTHETIC_SECRET_TOKEN_XYZ987'))
      assert.ok(!out.includes('synthetic.chat_42'))
      assert.ok(!out.includes('PWNED'))
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), 'tda-zalo-badrel-'))
  try {
    const pwnedMarker = path.join(tmpRoot, 'pwned')
    const validTarget = path.join(tmpRoot, 'valid-zalo.env')
    writeFileSync(validTarget, `ZALO_BOT_TOKEN=${SYNTHETIC_TOKEN}\nZALO_BOT_CHAT_ID=${SYNTHETIC_CHAT_ID}\n`)

    const badFiles: Array<{ label: string; setup: (filePath: string) => void }> = [
      { label: 'command substitution', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=$(touch ${pwnedMarker})\nZALO_BOT_CHAT_ID=abc\n`) },
      { label: 'semicolon injection', setup: (p) => writeFileSync(p, 'ZALO_BOT_TOKEN=123456:abcdefghij;echo PWNED\nZALO_BOT_CHAT_ID=abc\n') },
      { label: 'unauthorized key', setup: (p) => writeFileSync(p, 'DEEPSEEK_API_KEY=hijacked\n') },
      { label: 'invalid token format', setup: (p) => writeFileSync(p, 'ZALO_BOT_TOKEN=badtoken\nZALO_BOT_CHAT_ID=abc\n') },
      { label: 'invalid chat id format', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=${SYNTHETIC_TOKEN}\nZALO_BOT_CHAT_ID=../bad\n`) },
      { label: 'half config token only', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=${SYNTHETIC_TOKEN}\nZALO_BOT_CHAT_ID=\n`) },
      { label: 'half config chat only', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=\nZALO_BOT_CHAT_ID=${SYNTHETIC_CHAT_ID}\n`) },
      { label: 'half config missing chat key', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=${SYNTHETIC_TOKEN}\n`) },
      { label: 'CRLF line ending', setup: (p) => writeFileSync(p, `ZALO_BOT_TOKEN=${SYNTHETIC_TOKEN}\r\nZALO_BOT_CHAT_ID=${SYNTHETIC_CHAT_ID}\r\n`) },
      { label: 'symlink to valid file', setup: (p) => symlinkSync(validTarget, p) },
      { label: 'dangling symlink', setup: (p) => symlinkSync(path.join(tmpRoot, 'missing.env'), p) },
    ]

    for (const tc of badFiles) {
      const subDir = mkdtempSync(path.join(tmpRoot, 'case-'))
      const sandbox = setupReleaseSandbox(subDir, SAMPLE_RELEASE_SHA)
      tc.setup(sandbox.zaloEnvFile)
      const res = spawnSync('bash', ['deploy/scripts/deploy-release.sh', SAMPLE_RELEASE_SHA, 'tester', 'unknown'], {
        env: sandbox.env,
        encoding: 'utf8',
      })
      assert.equal(res.status, 2, `Expected exit 2 before flock for ${tc.label}, got ${res.status}: ${res.stderr}`)
      assert.equal(existsSync(pwnedMarker), false, `Command substitution ran for ${tc.label}`)
      assert.ok(!res.stdout.includes('PWNED'))
      assert.ok(!res.stderr.includes('SYNTHETIC_SECRET_TOKEN_XYZ987'))
      assert.match(res.stderr, /zalo/i, `Expected Zalo validation message for ${tc.label}: ${res.stderr}`)
    }
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})
