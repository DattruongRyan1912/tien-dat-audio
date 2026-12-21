import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type BrowserContext } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3197'
const SESSION_SECRET = process.env.TEST_SESSION_SECRET || 'e2e-local-secret-only'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

function mintAdminCookie(username = 'admin'): string {
  const payload = Buffer.from(
    JSON.stringify({ username, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url')
  const signature = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

async function createAuthContext(browser: Browser, viewport = { width: 1280, height: 800 }): Promise<BrowserContext> {
  const hostname = new URL(BASE_URL).hostname
  const ctx = await browser.newContext({ viewport })
  await ctx.addCookies([
    {
      name: 'sonic_admin_session',
      value: mintAdminCookie('admin'),
      domain: hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  return ctx
}

const CONTRAST_AND_OVERFLOW_SCRIPT = `(() => {
  const vw = window.innerWidth;
  const docOverflow = document.documentElement.scrollWidth > vw + 1;
  const cardShadows = Array.from(document.querySelectorAll('.card, .stat-card')).map((el) => getComputedStyle(el).boxShadow).filter((s) => s !== 'none');

  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  function toRgb(str) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000000';
    ctx.fillStyle = str;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }
  function srgb(v) {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function lum(rgb) {
    return 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
  }
  function comp(fg, bg) {
    const a = fg[3];
    return [Math.round(fg[0] * a + bg[0] * (1 - a)), Math.round(fg[1] * a + bg[1] * (1 - a)), Math.round(fg[2] * a + bg[2] * (1 - a)), 1];
  }
  function effBg(el) {
    const layers = [];
    let cur = el;
    while (cur) {
      const bg = getComputedStyle(cur).backgroundColor;
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') layers.unshift(toRgb(bg));
      cur = cur.parentElement;
    }
    let out = [255, 255, 255, 1];
    for (const l of layers) out = comp(l, out);
    return out;
  }
  function ratio(fg, bg) {
    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  const contrastFailures = [];
  const nodes = document.querySelectorAll('main h1, main h2, main h3, main p, main span, main a, main th, main td, main button, main label');
  for (const el of nodes) {
    const text = (el.textContent || '').trim();
    if (!text || el.children.length > 0) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0 || rect.right <= 0 || rect.left >= vw) continue;
    const r = ratio(toRgb(style.color), effBg(el));
    if (r < 4.5) {
      contrastFailures.push({ text: text.slice(0, 40), ratio: Number(r.toFixed(2)), color: style.color });
      if (contrastFailures.length >= 10) break;
    }
  }
  return { docOverflow, scrollWidth: document.documentElement.scrollWidth, vw, cardShadows, contrastFailures };
})()`

test('Milestone A admin ops, security, mock cleanup, and polish E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-MOA-1: real HTTP auth, system-health, audit-logs, bulk archive validation, and login rate limit', async () => {
    assert.equal((await fetch(`${BASE_URL}/api/admin/system-health`)).status, 401)
    assert.equal((await fetch(`${BASE_URL}/api/admin/system-health`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'test_zalo' }) })).status, 401)
    assert.equal((await fetch(`${BASE_URL}/api/admin/audit-logs`)).status, 401)
    assert.equal((await fetch(`${BASE_URL}/api/admin/contacts`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: ['507f1f77bcf86cd799439011'], status: 'archived' }) })).status, 401)

    const authHeaders = {
      cookie: `sonic_admin_session=${mintAdminCookie('admin')}`,
      'content-type': 'application/json',
    }

    const healthRes = await fetch(`${BASE_URL}/api/admin/system-health`, { headers: authHeaders })
    assert.equal(healthRes.status, 200)
    assert.match(healthRes.headers.get('cache-control') || '', /no-store/)
    const healthJson = await healthRes.json() as Record<string, unknown>
    assert.ok(healthJson.mongodb && healthJson.zalo && healthJson.clarity && healthJson.deepseek && healthJson.sessionSecret)

    const badAction = await fetch(`${BASE_URL}/api/admin/system-health`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'invalid' }),
    })
    assert.equal(badAction.status, 400)

    const testZalo1 = await fetch(`${BASE_URL}/api/admin/system-health`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'test_zalo' }),
    })
    assert.equal(testZalo1.status, 200)
    const testZaloBody = await testZalo1.json() as { ok: boolean; sent: boolean; reason?: string }
    assert.equal(testZaloBody.sent, false)

    const testZalo2 = await fetch(`${BASE_URL}/api/admin/system-health`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'test_zalo' }),
    })
    assert.equal(testZalo2.status, 429)
    assert.ok(Number(testZalo2.headers.get('retry-after')) > 0)

    assert.equal((await fetch(`${BASE_URL}/api/admin/audit-logs?action=evil`, { headers: authHeaders })).status, 400)
    assert.equal((await fetch(`${BASE_URL}/api/admin/audit-logs?limit=500`, { headers: authHeaders })).status, 200)

    assert.equal((await fetch(`${BASE_URL}/api/admin/contacts`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ ids: ['bad-id'], status: 'archived' }),
    })).status, 400)

    assert.equal((await fetch(`${BASE_URL}/api/admin/contacts`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ ids: ['507f1f77bcf86cd799439011'], status: 'closed' }),
    })).status, 400)

    for (let i = 0; i < 5; i++) {
      const loginFail = await fetch(`${BASE_URL}/api/admin/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({ username: 'e2e-lockout-user', password: `wrong-${i}` }),
      })
      assert.equal(loginFail.status, 401)
    }
    const loginLocked = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
      body: JSON.stringify({ username: 'e2e-lockout-user', password: 'wrong-final' }),
    })
    assert.equal(loginLocked.status, 429)
    assert.ok(Number(loginLocked.headers.get('retry-after')) > 0)
  })

  await t.test('TC-E2E-MOA-2: CRM internalNote, SLA overdue pill/badge, bulk archive + AdminDialog, and ARIA role=group', async () => {
    const now = Date.now()
    const leads = [
      {
        id: '507f1f77bcf86cd799439011',
        name: 'Nguyễn Quá Hạn',
        phone: '0934995657',
        interest: 'Dàn karaoke',
        status: 'new',
        source: 'website',
        createdAt: new Date(now - 3 * 3600_000).toISOString(),
      },
      {
        id: '507f1f77bcf86cd799439012',
        name: 'Trần Vừa Gửi',
        phone: '0911222333',
        interest: 'Loa bookshelf',
        status: 'new',
        source: 'website',
        createdAt: new Date(now - 20 * 60_000).toISOString(),
      },
      {
        id: '507f1f77bcf86cd799439013',
        name: 'Lê Đã Liên Hệ',
        phone: '0905111222',
        interest: 'Amply',
        status: 'contacted',
        source: 'website',
        createdAt: new Date(now - 5 * 3600_000).toISOString(),
      },
    ]
    const putPayloads: Array<Record<string, unknown>> = []
    const patchPayloads: Array<Record<string, unknown>> = []

    const ctx = await createAuthContext(browser)
    const page = await ctx.newPage()
    await page.route('**/api/admin/contacts', async (route) => {
      const method = route.request().method()
      if (method === 'GET') {
        await route.fulfill({ json: { data: leads } })
        return
      }
      if (method === 'PUT') {
        const body = JSON.parse(route.request().postData() || '{}') as Record<string, unknown>
        putPayloads.push(body)
        const target = leads.find((item) => item.id === body.id)
        await route.fulfill({ json: { data: { ...target, ...body } } })
        return
      }
      if (method === 'PATCH') {
        const body = JSON.parse(route.request().postData() || '{}') as { ids?: string[]; status?: string }
        patchPayloads.push(body)
        await route.fulfill({ json: { modifiedCount: body.ids?.length || 0 } })
        return
      }
      await route.continue()
    })

    try {
      await page.goto(`${BASE_URL}/admin/contacts`, { waitUntil: 'load' })
      await page.getByText('Nguyễn Quá Hạn').waitFor({ state: 'visible' })

      assert.equal(await page.locator('[role="tablist"]').count(), 0)
      const group = page.locator('[role="group"]').first()
      await group.waitFor({ state: 'visible' })

      const slaPill = page.getByRole('button', { name: /Quá hạn SLA/ })
      await slaPill.click()
      assert.equal(await slaPill.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.locator('tbody tr').count(), 1)
      assert.equal(await page.locator('[data-testid="sla-overdue-badge"]').count(), 1)

      await page.getByRole('button', { name: /Tất cả/ }).click()
      assert.equal(await page.locator('tbody tr').count(), 3)

      // Open detail modal and save internalNote
      await page.getByRole('button', { name: 'Chi tiết Nguyễn Quá Hạn' }).click()
      const dialog = page.locator('[role="dialog"][aria-modal="true"]')
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByLabel('Ghi chú chăm sóc nội bộ').fill('Đã gọi tư vấn loa JBL')
      await dialog.getByRole('button', { name: 'Lưu ghi chú' }).click()
      await page.locator('.toast-region [role="status"]').first().waitFor({ state: 'visible' })
      assert.deepEqual(putPayloads, [
        { id: '507f1f77bcf86cd799439011', internalNote: 'Đã gọi tư vấn loa JBL' },
      ])
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await page.getByText('Đã gọi tư vấn loa JBL').waitFor({ state: 'visible' })

      // Select all 3 visible leads at "Tất cả", then filter down to "Quá hạn SLA" -> bulk-bar & PATCH MUST only include the 1 visible lead!
      await page.getByLabel('Chọn tất cả lead đang hiển thị').check()
      await page.locator('.bulk-bar').waitFor({ state: 'visible' })
      assert.ok((await page.locator('.bulk-bar').textContent())?.includes('3'))

      await slaPill.click()
      assert.equal(await page.locator('tbody tr').count(), 1)
      assert.ok((await page.locator('.bulk-bar').textContent())?.includes('Đã chọn 1 yêu cầu'))

      await page.getByRole('button', { name: 'Lưu trữ đã chọn' }).click()
      const confirm = page.locator('[role="alertdialog"][aria-modal="true"]')
      await confirm.waitFor({ state: 'visible' })
      await page.keyboard.press('Escape')
      await confirm.waitFor({ state: 'hidden' })
      assert.deepEqual(patchPayloads, [])

      await page.getByRole('button', { name: 'Lưu trữ đã chọn' }).click()
      await confirm.waitFor({ state: 'visible' })
      await confirm.getByRole('button', { name: 'Lưu trữ' }).click()
      await confirm.waitFor({ state: 'hidden' })
      assert.deepEqual(patchPayloads, [
        {
          ids: ['507f1f77bcf86cd799439011'],
          status: 'archived',
        },
      ])
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-MOA-3: settings health card, audit-logs viewer, cleaned legacy pages, contrast, and overflow', async () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]
    const routes = ['/admin/settings', '/admin/audit-logs', '/admin/orders', '/admin/homepage', '/admin/theme']

    for (const routePath of routes) {
      for (const viewport of viewports) {
        const ctx = await createAuthContext(browser, viewport)
        const page = await ctx.newPage()
        const errors: string[] = []
        page.on('pageerror', (err) => errors.push(err.message))
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text())
        })
        await page.route('**/api/admin/business-profile', (r) => r.fulfill({
          json: {
            success: true,
            data: {
              name: 'Tiến Đạt Audio',
              alternateName: '',
              description: '',
              siteUrl: 'https://tiendataudioquangngai.id.vn',
              logo: '',
              phone: '0934995657',
              email: 'info@example.com',
              address: { formatted: 'Quảng Ngãi', streetAddress: '', addressLocality: '', addressRegion: '', addressCountry: 'VN' },
              businessHours: [],
              areaServed: [],
              services: [],
              socialLinks: [],
              mapEmbedUrl: '',
              mapUrl: '',
            },
          },
        }))
        await page.route('**/api/admin/system-health', (r) => {
          if (r.request().method() === 'POST') {
            return r.fulfill({ json: { ok: true, sent: true, messageId: 'zalo-test-1' } })
          }
          return r.fulfill({
            json: {
              nodeEnv: 'production',
              mongodb: { configured: true, ok: true, latencyMs: 8, errorCode: null },
              zalo: { configured: true, valid: true, tokenConfigured: true, chatIdConfigured: true },
              clarity: { configured: true, valid: true },
              deepseek: { configured: true },
              sessionSecret: { configured: true },
              checkedAt: '2026-12-21T03:00:00.000Z',
            },
          })
        })
        await page.route('**/api/admin/audit-logs*', (r) => {
          const url = new URL(r.request().url())
          const action = url.searchParams.get('action')
          const items = action === 'lead.update'
            ? [{ id: 'a1', actor: 'admin', action: 'lead.update', targetType: 'lead', targetId: '507f1f77bcf86cd799439011', summary: 'Cập nhật trạng thái lead', createdAt: '2026-12-21T02:00:00.000Z' }]
            : [
                { id: 'a1', actor: 'admin', action: 'lead.update', targetType: 'lead', targetId: '507f1f77bcf86cd799439011', summary: 'Cập nhật trạng thái lead', createdAt: '2026-12-21T02:00:00.000Z' },
                { id: 'a2', actor: 'admin', action: 'product.create', targetType: 'product', targetId: 'p1', summary: 'Thêm sản phẩm JBL', createdAt: '2026-12-21T01:00:00.000Z' },
              ]
          return r.fulfill({ json: { data: items } })
        })

        try {
          const res = await page.goto(`${BASE_URL}${routePath}`, { waitUntil: 'load' })
          assert.equal(res?.status(), 200, `Expected 200 on ${routePath}`)
          await page.waitForTimeout(250)

          if (routePath === '/admin/settings' && viewport.width === 1280) {
            await page.getByText('Trạng thái tích hợp').waitFor({ state: 'visible' })
            await page.getByRole('button', { name: 'Gửi tin kiểm tra Zalo' }).click()
            await page.locator('.toast-region [role="status"]').first().waitFor({ state: 'visible' })
          }

          if (routePath === '/admin/audit-logs' && viewport.width === 1280) {
            const active = await page.evaluate(`Array.from(document.querySelectorAll('.admin-nav-item.active')).map((el) => el.getAttribute('href'))`)
            assert.deepEqual(active, ['/admin/audit-logs'])
            assert.equal(await page.locator('.admin-breadcrumb-current').textContent(), 'Nhật ký hoạt động')
            assert.equal(await page.locator('tbody tr').count(), 2)
            await page.getByLabel('Lọc loại thao tác').selectOption('lead.update')
            await page.waitForTimeout(200)
            assert.equal(await page.locator('tbody tr').count(), 1)
          }

          if (['/admin/orders', '/admin/homepage', '/admin/theme'].includes(routePath)) {
            const text = (await page.evaluate('document.body.textContent || ""')) as string
            assert.ok(!text.includes('ORD-001'), `${routePath} must not contain mock ORD-001`)
            assert.ok(!text.includes('Nguyễn Văn A'), `${routePath} must not contain mock Nguyễn Văn A`)
          }

          const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
            docOverflow: boolean
            scrollWidth: number
            vw: number
            cardShadows: string[]
            contrastFailures: unknown[]
          }
          assert.equal(audit.docOverflow, false, `Overflow on ${routePath} (${viewport.width}): ${audit.scrollWidth} > ${audit.vw}`)
          assert.deepEqual(audit.cardShadows, [], `Cards must have zero box-shadow on ${routePath}`)
          assert.deepEqual(audit.contrastFailures, [], `Contrast failures on ${routePath} (${viewport.width}): ${JSON.stringify(audit.contrastFailures)}`)
          assert.deepEqual(errors, [], `Runtime errors on ${routePath} (${viewport.width}): ${errors.join('; ')}`)
        } finally {
          await ctx.close()
        }
      }
    }
  })

  await t.test('TC-E2E-MOA-4: ARIA role=group on Posts/SocialPosts and Assistant rebuild dialog busy state', async () => {
    const ctx = await createAuthContext(browser)
    const page = await ctx.newPage()
    await page.route('**/api/admin/posts?*', (r) => r.fulfill({ json: { success: true, data: { items: [], total: 0, page: 1, limit: 100 } } }))
    await page.route('**/api/admin/seo/strategy', (r) => r.fulfill({ json: { success: true, data: { keywords: [], ai: { enabled: true, positioning: '', entityFacts: [], services: [], answerGuidelines: [], faqs: [] } } } }))
    await page.route('**/api/admin/social-posts?*', (r) => r.fulfill({ json: { success: true, data: { items: [], total: 0, page: 1, limit: 30 } } }))
    await page.route('**/api/admin/assistant/overview', (r) => r.fulfill({
      json: {
        data: {
          rollout: 'knowledge_public',
          flags: { exactFacts: true, tools: true, knowledge: true, advisor: false, conversations: true, graphMode: 'off' },
          knowledge: { knowledge: 0, sources: 0, claims: 0, compatibility: 0, articleChunks: 0, pendingGraphSync: 0 },
          conversations: { sessions: 0, messages: 0, feedback: 0, helpful: 0, unanswered: 0 },
          graph: { enabled: false, available: false, database: 'neo4j', latencyMs: 0, errorCode: 'NOT_CONFIGURED' },
        },
      },
    }))
    await page.route('**/api/admin/assistant/graph', async (r) => {
      if (r.request().method() === 'POST') {
        await new Promise((resolve) => setTimeout(resolve, 450))
        await r.fulfill({ json: { data: { available: false, healthy: false, generatedAt: new Date().toISOString(), mongoCounts: {}, graphCounts: {}, drift: {}, relationCounts: {}, graphRelationCounts: {}, relationDrift: {}, missingNodes: 0, unexpectedNodes: 0, hashMismatches: 0, errorCode: 'NOT_CONFIGURED' } } })
        return
      }
      await r.fulfill({ json: { data: { enabled: false, available: false, database: 'neo4j', latencyMs: 0, errorCode: 'NOT_CONFIGURED' } } })
    })

    try {
      for (const pathName of ['/admin/posts', '/admin/social-posts']) {
        await page.goto(`${BASE_URL}${pathName}`, { waitUntil: 'load' })
        assert.equal(await page.locator('[role="tablist"]').count(), 0, `${pathName} must not use role="tablist"`)
        const draftBtn = page.getByRole('button', { name: /Bản nháp/ })
        await draftBtn.click()
        assert.equal(await draftBtn.getAttribute('aria-pressed'), 'true', `${pathName} filter pill must set aria-pressed="true"`)
      }

      await page.goto(`${BASE_URL}/admin/assistant`, { waitUntil: 'load' })
      await page.getByRole('button', { name: /Graph/ }).click()
      await page.getByRole('button', { name: /Rebuild projection/ }).click()
      const dialog = page.locator('[role="alertdialog"][aria-modal="true"]')
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByRole('button', { name: 'Rebuild ngay' }).click()

      // Immediately while 450ms request is in-flight: dialog stays visible and confirm button is disabled with "Đang xử lý..."
      await page.waitForTimeout(80)
      assert.equal(await dialog.isVisible(), true, 'Dialog must stay visible while rebuild request is in-flight')
      const busyBtn = dialog.getByRole('button', { name: 'Đang xử lý...' })
      assert.equal(await busyBtn.isDisabled(), true, 'Confirm button must be disabled while busy')
      await dialog.waitFor({ state: 'hidden', timeout: 3000 })
    } finally {
      await ctx.close()
    }
  })
})
