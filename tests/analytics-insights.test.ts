import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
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

function makeWorkflowStubEnv(tmpDir: string, clarityId: string) {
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
      NEXT_PUBLIC_CLARITY_ID: clarityId,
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
  const analyticsEnvFile = path.join(sharedDir, 'runtime-analytics.env')
  mkdirSync(releaseDir, { recursive: true })
  mkdirSync(sharedDir, { recursive: true })
  mkdirSync(binDir, { recursive: true })
  writeFileSync(path.join(releaseDir, 'package-lock.json'), '{}\n')
  writeFileSync(envFile, 'MONGODB_URI=mongodb://127.0.0.1:27017\nNEXT_PUBLIC_CLARITY_ID=OLDID123\n')
  // Stub flock to fail deterministically so deploy-release.sh exits with code 3 right after analytics env guard
  const flockStub = path.join(binDir, 'flock')
  writeFileSync(flockStub, '#!/usr/bin/env bash\nexit 1\n')
  chmodSync(flockStub, 0o755)
  return {
    appRoot,
    envFile,
    analyticsEnvFile,
    env: {
      ...process.env,
      APP_ROOT: appRoot,
      ENV_FILE: envFile,
      ANALYTICS_ENV_FILE: analyticsEnvFile,
      PATH: `${binDir}:${process.env.PATH || ''}`,
    },
  }
}

const SAMPLE_RELEASE_SHA = '1111111111111111111111111111111111111111'

test('TC-AI-5: deploy.yml and deploy-release.sh safely validate and pipe NEXT_PUBLIC_CLARITY_ID', () => {
  const workflow = readSource('.github/workflows/deploy.yml')
  const deployScript = readSource('deploy/scripts/deploy-release.sh')

  const syntaxCheck = spawnSync('bash', ['-n', 'deploy/scripts/deploy-release.sh'], { encoding: 'utf8' })
  assert.equal(syntaxCheck.status, 0, `deploy-release.sh syntax error: ${syntaxCheck.stderr}`)

  const aiIdx = workflow.indexOf('- name: Configure private AI runtime')
  const analyticsIdx = workflow.indexOf('- name: Configure public analytics runtime')
  const activateIdx = workflow.indexOf('- name: Activate and verify release')
  assert.ok(aiIdx !== -1 && analyticsIdx > aiIdx && activateIdx > analyticsIdx, 'Analytics step must run after AI runtime and before Activate')

  const { envBlock, runScript } = extractWorkflowStepRun(workflow, 'Configure public analytics runtime')
  assert.ok(envBlock.includes('NEXT_PUBLIC_CLARITY_ID: ${{ vars.NEXT_PUBLIC_CLARITY_ID }}'), 'Must pass Clarity var through env: block')
  assert.ok(!runScript.includes('${{'), 'Must never interpolate GitHub expressions directly inside run: script')

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-wf-happy-'))
  try {
    const stub = makeWorkflowStubEnv(tmpDir, 'AbCd123456')
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', runScript], { env: stub.env, encoding: 'utf8' })
    assert.equal(result.status, 0, `Expected step exit 0, got ${result.status}: ${result.stderr}`)
    assert.equal(existsSync(stub.calledFile), true, 'Expected ssh stub to be invoked once')
    const sshArgs = readFileSync(stub.argsFile, 'utf8')
    assert.ok(sshArgs.includes('BatchMode=yes'))
    assert.ok(sshArgs.includes('IdentitiesOnly=yes'))
    assert.ok(sshArgs.includes('StrictHostKeyChecking=yes'))
    assert.ok(sshArgs.includes('set -eu; umask 077;'))
    assert.ok(sshArgs.includes('runtime_file=/srv/tiendataudio/shared/runtime-analytics.env'))
    assert.ok(sshArgs.includes('chmod 0600'))
    assert.ok(sshArgs.includes('mv -f'))
    assert.equal(readFileSync(stub.stdinFile, 'utf8'), 'NEXT_PUBLIC_CLARITY_ID=AbCd123456\n')
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }

  assert.ok(
    deployScript.includes('ANALYTICS_ENV_FILE="${ANALYTICS_ENV_FILE:-$APP_ROOT/shared/runtime-analytics.env}"'),
    'deploy-release.sh must define ANALYTICS_ENV_FILE default',
  )
  const writeEnvFn = deployScript.slice(deployScript.indexOf('write_release_env()'), deployScript.indexOf('\nreceipt()'))
  const graphInWrite = writeEnvFn.indexOf('GRAPH_ENV_FILE')
  const analyticsInWrite = writeEnvFn.indexOf('ANALYTICS_ENV_FILE')
  assert.ok(graphInWrite !== -1 && analyticsInWrite > graphInWrite, 'write_release_env must append ANALYTICS_ENV_FILE after GRAPH_ENV_FILE')
  assert.ok(writeEnvFn.includes("printf '\\n'"), 'write_release_env must separate ANALYTICS_ENV_FILE with newline')

  const sourceBlock = deployScript.slice(deployScript.indexOf('set -a'), deployScript.indexOf('set +a'))
  assert.ok(
    sourceBlock.indexOf('source "$ANALYTICS_ENV_FILE"') > sourceBlock.indexOf('source "$GRAPH_ENV_FILE"'),
    'deploy-release.sh must source ANALYTICS_ENV_FILE after GRAPH_ENV_FILE',
  )
  assert.ok(deployScript.indexOf('source "$ANALYTICS_ENV_FILE"') < deployScript.indexOf('npm run build'))
})

test('TC-AI-6: analytics env handles empty override, boundary lengths 6/20, missing/0-byte file, and overrides ENV_FILE', () => {
  const workflow = readSource('.github/workflows/deploy.yml')
  const { runScript } = extractWorkflowStepRun(workflow, 'Configure public analytics runtime')

  for (const val of ['', 'a1b2c3', 'A'.repeat(20)]) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-wf-edge-'))
    try {
      const stub = makeWorkflowStubEnv(tmpDir, val)
      const result = spawnSync('bash', ['-eo', 'pipefail', '-c', runScript], { env: stub.env, encoding: 'utf8' })
      assert.equal(result.status, 0, `Expected exit 0 for length=${val.length}: ${result.stderr}`)
      assert.equal(readFileSync(stub.stdinFile, 'utf8'), `NEXT_PUBLIC_CLARITY_ID=${val}\n`)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  const validFileCases: Array<{ label: string; content: string | null }> = [
    { label: 'missing analytics file', content: null },
    { label: 'zero-byte analytics file', content: '' },
    { label: 'explicit empty override', content: 'NEXT_PUBLIC_CLARITY_ID=\n' },
    { label: '6-char boundary id', content: 'NEXT_PUBLIC_CLARITY_ID=a1b2c3\n' },
    { label: '20-char boundary id', content: `NEXT_PUBLIC_CLARITY_ID=${'A'.repeat(20)}\n` },
  ]

  for (const tc of validFileCases) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-rel-edge-'))
    try {
      const sandbox = setupReleaseSandbox(tmpDir, SAMPLE_RELEASE_SHA)
      if (tc.content !== null) {
        writeFileSync(sandbox.analyticsEnvFile, tc.content)
      }
      const result = spawnSync('bash', ['deploy/scripts/deploy-release.sh', SAMPLE_RELEASE_SHA, 'tester', 'unknown'], {
        env: sandbox.env,
        encoding: 'utf8',
      })
      assert.equal(result.status, 3, `Expected flock stop (exit 3) for ${tc.label}, got ${result.status}: ${result.stderr}`)
      assert.ok(result.stderr.includes('Another deployment is already running.'), `Unexpected stderr for ${tc.label}: ${result.stderr}`)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  // Case E: explicit clear overrides prior value from ENV_FILE even when previous file lacks trailing newline
  const tmpOverride = mkdtempSync(path.join(os.tmpdir(), 'tda-override-'))
  try {
    const oldFile = path.join(tmpOverride, 'old.env')
    const analyticsFile = path.join(tmpOverride, 'analytics.env')
    writeFileSync(oldFile, 'NEXT_PUBLIC_CLARITY_ID=OLDID123')
    writeFileSync(analyticsFile, 'NEXT_PUBLIC_CLARITY_ID=\n')
    const check = spawnSync(
      'bash',
      ['-c', `set -a; source "${oldFile}"; source "${analyticsFile}"; set +a; printf 'VAL=[%s]' "$NEXT_PUBLIC_CLARITY_ID"`],
      { encoding: 'utf8' },
    )
    assert.equal(check.status, 0, check.stderr)
    assert.equal(check.stdout, 'VAL=[]')
  } finally {
    rmSync(tmpOverride, { recursive: true, force: true })
  }
})

test('TC-AI-7: deploy workflow and deploy-release.sh fail closed on invalid IDs, injection payloads, and symlinks', () => {
  const workflow = readSource('.github/workflows/deploy.yml')
  const { runScript } = extractWorkflowStepRun(workflow, 'Configure public analytics runtime')

  const badIds = [
    '12345',
    'a'.repeat(21),
    '   ',
    'abc-1234',
    'abc_1234',
    'abc123\nEVIL=1',
    'abc123\n',
    'abc123$(id)',
    'éééééé',
  ]
  for (const badId of badIds) {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'tda-wf-bad-'))
    try {
      const stub = makeWorkflowStubEnv(tmpDir, badId)
      const result = spawnSync('bash', ['-eo', 'pipefail', '-c', runScript], { env: stub.env, encoding: 'utf8' })
      assert.notEqual(result.status, 0, `Expected non-zero exit for invalid Clarity ID length=${badId.length}`)
      assert.equal(existsSync(stub.calledFile), false, `ssh must NOT be called for invalid ID length=${badId.length}`)
      assert.ok(!result.stderr.includes(badId.trim()) || badId.trim() === '', 'stderr must not echo raw Clarity ID')
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), 'tda-rel-bad-'))
  try {
    const pwnedMarker = path.join(tmpRoot, 'pwned')
    const validTarget = path.join(tmpRoot, 'valid-target.env')
    writeFileSync(validTarget, 'NEXT_PUBLIC_CLARITY_ID=AbCd123456\n')

    const badFiles: Array<{ label: string; setup: (filePath: string) => void }> = [
      { label: 'command substitution', setup: (p) => writeFileSync(p, `NEXT_PUBLIC_CLARITY_ID=$(touch ${pwnedMarker})\n`) },
      { label: 'semicolon injection', setup: (p) => writeFileSync(p, 'NEXT_PUBLIC_CLARITY_ID=abc12345;echo PWNED\n') },
      { label: 'unauthorized env key', setup: (p) => writeFileSync(p, 'DEEPSEEK_API_KEY=hijacked\n') },
      { label: 'too short 5 chars', setup: (p) => writeFileSync(p, 'NEXT_PUBLIC_CLARITY_ID=12345\n') },
      { label: 'too long 21 chars', setup: (p) => writeFileSync(p, `NEXT_PUBLIC_CLARITY_ID=${'a'.repeat(21)}\n`) },
      { label: 'CRLF line ending', setup: (p) => writeFileSync(p, 'NEXT_PUBLIC_CLARITY_ID=abc12345\r\n') },
      { label: 'symlink to valid file', setup: (p) => symlinkSync(validTarget, p) },
      { label: 'dangling symlink', setup: (p) => symlinkSync(path.join(tmpRoot, 'missing.env'), p) },
    ]

    for (const tc of badFiles) {
      const subDir = mkdtempSync(path.join(tmpRoot, 'case-'))
      const sandbox = setupReleaseSandbox(subDir, SAMPLE_RELEASE_SHA)
      tc.setup(sandbox.analyticsEnvFile)
      const result = spawnSync('bash', ['deploy/scripts/deploy-release.sh', SAMPLE_RELEASE_SHA, 'tester', 'unknown'], {
        env: sandbox.env,
        encoding: 'utf8',
      })
      assert.equal(result.status, 2, `Expected exit 2 before flock for ${tc.label}, got ${result.status}: ${result.stderr}`)
      assert.equal(existsSync(pwnedMarker), false, `Command substitution executed for ${tc.label}`)
      assert.ok(!result.stdout.includes('PWNED'), `Injected command stdout leaked for ${tc.label}`)
      assert.match(result.stderr, /analytics/i, `Expected analytics validation error on stderr for ${tc.label}`)
    }
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})
