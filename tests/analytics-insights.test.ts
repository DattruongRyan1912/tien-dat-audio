import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import {
  aggregateTrafficSources,
  classifyTrafficSource,
  computePercentage,
  formatDurationSeconds,
  isAdminAnalyticsPath,
  sanitizeEngagedSeconds,
  sanitizeScrollPercent,
  scheduleClarityLoad,
  validateClarityProjectId,
} from '../src/lib/analytics-insights'
import { getGrowthDashboard } from '../src/lib/analytics-repository'
import { POST } from '../src/app/api/analytics/events/route'

const PROD_ORIGIN = 'https://tiendataudioquangngai.id.vn'
const PROD_HOST = 'tiendataudioquangngai.id.vn'

function readSource(relPath: string) {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function makeProxyRequest(body: unknown, origin = PROD_ORIGIN) {
  return new Request('http://127.0.0.1:3000/api/analytics/events', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      host: PROD_HOST,
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify(body),
  })
}

test('TC-AI-1: pure analytics helpers validate IDs, classify sources, sanitize values, and aggregate top sources', () => {
  assert.equal(validateClarityProjectId('k8x9m2ab'), 'k8x9m2ab')
  assert.equal(validateClarityProjectId('  AbCd123456  '), 'AbCd123456')
  assert.equal(validateClarityProjectId('a1b2c3'), 'a1b2c3')
  assert.equal(validateClarityProjectId('a'.repeat(20)), 'a'.repeat(20))

  assert.equal(classifyTrafficSource('', 'google', PROD_HOST), 'Google Search')
  assert.equal(classifyTrafficSource('', 'fb_ads', PROD_HOST), 'Facebook')
  assert.equal(classifyTrafficSource('', 'zalo', PROD_HOST), 'Zalo')
  assert.equal(classifyTrafficSource('', 'bing', PROD_HOST), 'Bing')
  assert.equal(classifyTrafficSource('https://www.google.com.vn/search?q=loa', '', PROD_HOST), 'Google Search')
  assert.equal(classifyTrafficSource('https://l.facebook.com/l.php?u=x', '', PROD_HOST), 'Facebook')
  assert.equal(classifyTrafficSource('https://chat.zalo.me/', '', PROD_HOST), 'Zalo')
  assert.equal(classifyTrafficSource('https://www.bing.com/search?q=loa', '', PROD_HOST), 'Bing')
  assert.equal(classifyTrafficSource('https://tiendataudioquangngai.id.vn/products', '', PROD_HOST), 'Nội bộ')
  assert.equal(classifyTrafficSource('', '', PROD_HOST), 'Trực tiếp')
  assert.equal(classifyTrafficSource('https://www.tinhte.vn/thread/123', '', PROD_HOST), 'tinhte.vn')
  assert.equal(classifyTrafficSource('https://www.google.com/', 'zalo', PROD_HOST), 'Zalo')

  assert.equal(sanitizeScrollPercent(25), 25)
  assert.equal(sanitizeScrollPercent(50), 50)
  assert.equal(sanitizeScrollPercent(75), 75)
  assert.equal(sanitizeScrollPercent(100), 100)

  assert.equal(sanitizeEngagedSeconds(1), 1)
  assert.equal(sanitizeEngagedSeconds(5), 5)
  assert.equal(sanitizeEngagedSeconds(1800), 1800)

  assert.equal(computePercentage(1, 4), 25)
  assert.equal(computePercentage(1, 3), 33.3)
  assert.equal(computePercentage(5, 4), 100)

  assert.equal(formatDurationSeconds(0), '0s')
  assert.equal(formatDurationSeconds(45), '45s')
  assert.equal(formatDurationSeconds(125), '2m 5s')

  const sessions = Array.from({ length: 10 }, (_, idx) => ({
    source: `src-${idx}`,
    hasIntent: idx % 2 === 0,
  }))
  sessions.push(
    { source: 'Google Search', hasIntent: true },
    { source: 'Google Search', hasIntent: true },
    { source: 'Google Search', hasIntent: false },
    { source: 'Zalo', hasIntent: true },
    { source: 'Zalo', hasIntent: false },
  )
  const aggregated = aggregateTrafficSources(sessions)
  assert.equal(aggregated.length, 8)
  assert.deepEqual(aggregated[0], { source: 'Google Search', sessions: 3, intentSessions: 2, conversionRate: 66.7 })
  assert.deepEqual(aggregated[1], { source: 'Zalo', sessions: 2, intentSessions: 1, conversionRate: 50 })
})

test('TC-AI-2: rejects XSS Clarity IDs, spoofed referrer hosts, invalid scroll/engaged values, and admin paths', () => {
  const invalidIds: unknown[] = [
    undefined,
    null,
    '',
    '   ',
    '12345',
    'a'.repeat(21),
    'abc123" onload=alert(1)',
    'abc-1234',
    'abc_1234',
    '../evil',
    'abc123\n<script>',
  ]
  for (const raw of invalidIds) {
    assert.equal(validateClarityProjectId(raw), '', `Expected empty ID for ${JSON.stringify(raw)}`)
  }

  assert.equal(classifyTrafficSource('not-a-url', '', PROD_HOST), 'Trực tiếp')
  assert.equal(classifyTrafficSource('javascript:alert(1)', '', PROD_HOST), 'Trực tiếp')
  assert.equal(classifyTrafficSource('https://evil-google.com/', '', PROD_HOST), 'evil-google.com')
  assert.equal(classifyTrafficSource('https://google.com.evil.org/', '', PROD_HOST), 'google.com.evil.org')
  assert.equal(classifyTrafficSource('https://notfacebook.example/', '', PROD_HOST), 'notfacebook.example')
  assert.equal(classifyTrafficSource('https://tiendataudioquangngai.id.vn.evil.com/', '', PROD_HOST), 'tiendataudioquangngai.id.vn.evil.com')

  const invalidScroll: unknown[] = [0, 10, 25.5, 33, 101, -25, '25', null, undefined, Number.NaN, true]
  for (const value of invalidScroll) {
    assert.equal(sanitizeScrollPercent(value), undefined, `Expected undefined scrollPercent for ${JSON.stringify(value)}`)
  }

  const invalidEngaged: unknown[] = [0, -1, 0.5, 12.5, 1801, 99999, '10', null, undefined, Number.NaN, Number.POSITIVE_INFINITY, true]
  for (const value of invalidEngaged) {
    assert.equal(sanitizeEngagedSeconds(value), undefined, `Expected undefined engagedSeconds for ${JSON.stringify(value)}`)
  }

  assert.equal(computePercentage(0, 0), 0)
  assert.equal(computePercentage(5, 0), 0)
  assert.equal(computePercentage(-1, 10), 0)
  assert.equal(computePercentage(Number.NaN, 10), 0)
  assert.equal(computePercentage(1, -5), 0)

  for (const p of ['/admin', '/admin/', '/admin/seo/dashboard', '/admin?tab=1']) {
    assert.equal(isAdminAnalyticsPath(p), true, `Expected admin path: ${p}`)
  }
  for (const p of ['/', '/administrator', '/kien-thuc/admin-guide', '', null, undefined]) {
    assert.equal(isAdminAnalyticsPath(p), false, `Expected non-admin path: ${JSON.stringify(p)}`)
  }
})

test('TC-AI-3: POST /api/analytics/events accepts new events and strictly rejects invalid payloads & admin paths', async () => {
  const prevMongo = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const validCases = [
      { type: 'social_share', sessionId: 's-1', path: '/bai-viet/cong-trinh-1' },
      { type: 'scroll_depth', sessionId: 's-1', path: '/kien-thuc/test', scrollPercent: 50 },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: 42 },
    ]
    for (const payload of validCases) {
      const res = await POST(makeProxyRequest(payload))
      assert.equal(res.status, 202, `Expected 202 for ${JSON.stringify(payload)}`)
      assert.deepEqual(await res.json(), { accepted: true, stored: false })
    }

    const badPayloads = [
      { type: 'scroll_depth', sessionId: 's-1', path: '/kien-thuc/test' },
      { type: 'scroll_depth', sessionId: 's-1', path: '/kien-thuc/test', scrollPercent: 33 },
      { type: 'scroll_depth', sessionId: 's-1', path: '/kien-thuc/test', scrollPercent: '50' },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test' },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: 0 },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: -5 },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: 1801 },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: 12.5 },
      { type: 'engaged_time', sessionId: 's-1', path: '/kien-thuc/test', engagedSeconds: '15' },
      { type: 'page_view', sessionId: 's-1', path: '/admin' },
      { type: 'page_view', sessionId: 's-1', path: '/admin/seo/dashboard' },
    ]
    for (const payload of badPayloads) {
      const res = await POST(makeProxyRequest(payload))
      assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(payload)}`)
      assert.deepEqual(await res.json(), { accepted: false })
    }

    const spoofRes = await POST(makeProxyRequest({ type: 'social_share', sessionId: 's-1', path: '/' }, 'https://evil.example'))
    assert.equal(spoofRes.status, 403)
    assert.deepEqual(await spoofRes.json(), { accepted: false })
  } finally {
    if (prevMongo === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevMongo
  }
})

test('TC-AI-4: dashboard fallback backward compatibility, Clarity lazy scheduler, and static security contracts', async () => {
  const prevMongo = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const dashboard = await getGrowthDashboard(30)
    assert.equal(dashboard.days, 30)
    assert.equal(dashboard.sessions, 0)
    assert.equal(dashboard.leads, 0)
    assert.equal(dashboard.articleViews, 0)
    assert.equal(dashboard.articleCTAs, 0)
    assert.equal(dashboard.productViews, 0)
    assert.equal(dashboard.productCTAs, 0)
    assert.equal(dashboard.phoneClicks, 0)
    assert.equal(dashboard.zaloClicks, 0)
    assert.equal(dashboard.mapClicks, 0)
    assert.equal(dashboard.conversionRate, 0)
    assert.equal(dashboard.socialShares, 0)
    assert.equal(dashboard.contactIntentSessions, 0)
    assert.equal(dashboard.contactIntentRate, 0)
    assert.equal(dashboard.avgEngagedSeconds, 0)
    assert.deepEqual(dashboard.scrollFunnel, { p25: 0, p50: 0, p75: 0, p100: 0 })
    assert.deepEqual(dashboard.topArticles, [])
    assert.deepEqual(dashboard.topProducts, [])
    assert.deepEqual(dashboard.topSources, [])
    assert.deepEqual(dashboard.topPaths, [])
  } finally {
    if (prevMongo === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevMongo
  }

  // Clarity lazy scheduler tests
  const listeners = new Map<string, Set<() => void>>()
  let timeoutFn: (() => void) | null = null
  let clearedTimeout = false
  let loadCalls = 0
  const fireTimeout = () => {
    const cb = timeoutFn
    timeoutFn = null
    if (cb) cb()
  }

  const fakeTarget = {
    addEventListener: (event: string, fn: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(fn)
    },
    removeEventListener: (event: string, fn: () => void) => {
      listeners.get(event)?.delete(fn)
    },
    setTimeout: (fn: () => void) => {
      timeoutFn = fn
      return 1
    },
    clearTimeout: () => {
      clearedTimeout = true
      timeoutFn = null
    },
  }

  // Triggers once on first interaction, ignores subsequent triggers
  const cancel1 = scheduleClarityLoad(fakeTarget, () => { loadCalls += 1 })
  assert.equal(loadCalls, 0, 'Clarity must not load eagerly on mount')
  listeners.get('pointerdown')?.forEach((fn) => fn())
  listeners.get('scroll')?.forEach((fn) => fn())
  fireTimeout()
  assert.equal(loadCalls, 1, 'Clarity must load at most once')
  cancel1()

  // Triggers once via idle timeout fallback when no interaction occurs
  loadCalls = 0
  const cancel2 = scheduleClarityLoad(fakeTarget, () => { loadCalls += 1 })
  assert.equal(loadCalls, 0)
  fireTimeout()
  assert.equal(loadCalls, 1)
  cancel2()

  // Cleanup cancels listeners & timer before load triggers
  loadCalls = 0
  clearedTimeout = false
  const cancel3 = scheduleClarityLoad(fakeTarget, () => { loadCalls += 1 })
  cancel3()
  assert.equal(clearedTimeout, true)
  listeners.get('keydown')?.forEach((fn) => fn())
  assert.equal(loadCalls, 0)

  // Static contracts
  const clarity = readSource('src/components/analytics/MicrosoftClarity.tsx')
  assert.ok(!clarity.includes('dangerouslySetInnerHTML'), 'MicrosoftClarity must not use dangerouslySetInnerHTML')
  assert.ok(!clarity.includes('innerHTML'), 'MicrosoftClarity must not use innerHTML')
  assert.ok(clarity.includes('validateClarityProjectId'), 'MicrosoftClarity must validate Clarity project ID')
  assert.ok(clarity.includes('isAdminAnalyticsPath'), 'MicrosoftClarity must skip /admin routes')

  const layout = readSource('src/app/layout.tsx')
  assert.ok(!layout.includes("from 'next/headers'"), 'layout.tsx must avoid next/headers cookies')
  assert.ok(layout.includes('validateClarityProjectId'), 'layout.tsx must validate Clarity ID before mounting')
  assert.ok(layout.includes('{clarityProjectId && <MicrosoftClarity projectId={clarityProjectId} />}'), 'layout.tsx must conditionally mount MicrosoftClarity')

  const dashboardPage = readSource('src/app/admin/seo/dashboard/page.tsx')
  assert.ok(dashboardPage.includes("export const dynamic = 'force-dynamic'"), 'dashboard must be force-dynamic')
  assert.ok(!dashboardPage.includes('border-white/10'), 'dashboard must use semantic border token')
  assert.ok(!dashboardPage.includes('text-[#858989]'), 'dashboard must use WCAG-safe semantic text tokens')
  assert.ok(!dashboardPage.includes('text-[var(--sonic-subtle)]'), 'dashboard must not use low-contrast --sonic-subtle text')

  const envExample = readSource('.env.example')
  assert.match(envExample, /^NEXT_PUBLIC_CLARITY_ID=$/m, '.env.example must document NEXT_PUBLIC_CLARITY_ID=')

  const repository = readSource('src/lib/analytics-repository.ts')
  assert.ok(
    repository.includes("path: { $type: 'string', $ne: '', $not: ADMIN_PATH_REGEX }"),
    'topPaths query must preserve ADMIN_PATH_REGEX exclusion alongside $type string filter',
  )
  assert.ok(
    repository.includes("engagedSeconds: { $type: 'number', $gte: 1, $lte: 1800 }"),
    'engagedStats query must constrain engagedSeconds to numeric range 1..1800',
  )
  assert.ok(
    repository.includes("{ $isNumber: '$engagedSeconds' }") && repository.includes("{ $lte: ['$engagedSeconds', 1800] }"),
    'topPaths engagedSum/engagedCount must guard numeric type and upper bound <= 1800',
  )
  assert.ok(
    clarity.includes('if (isAdminAnalyticsPath(window.location.pathname)) return'),
    'injectClarityScript must double-check admin path before injecting script tag',
  )
  assert.ok(
    clarity.includes('if (document.getElementById(CLARITY_SCRIPT_ID)) return\n    return scheduleClarityLoad'),
    'MicrosoftClarity useEffect must skip re-scheduling once script is already mounted',
  )
})
