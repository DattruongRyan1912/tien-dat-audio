import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type BrowserContext } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3198'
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
  const ctx = await browser.newContext({ viewport, acceptDownloads: true })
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

test('Milestone B productivity and growth tools E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-MOB-1: real HTTP auth, product PUT validation boundaries, and /admin/quotes redirect', async () => {
    assert.equal(
      (await fetch(`${BASE_URL}/api/admin/products?id=prod-1`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ price: 1000 }),
      })).status,
      401,
    )

    const quoteRedirect = await fetch(`${BASE_URL}/admin/quotes`, { redirect: 'manual' })
    assert.ok(quoteRedirect.status === 307 || quoteRedirect.status === 308 || quoteRedirect.status === 302)
    assert.ok((quoteRedirect.headers.get('location') || '').includes('/admin/login'))

    const authHeaders = {
      cookie: `sonic_admin_session=${mintAdminCookie('admin')}`,
      'content-type': 'application/json',
    }
    assert.equal((await fetch(`${BASE_URL}/api/admin/products`, { method: 'PUT', headers: authHeaders, body: JSON.stringify({ price: 1000 }) })).status, 400)
    assert.equal((await fetch(`${BASE_URL}/api/admin/products?id=prod-1`, { method: 'PUT', headers: authHeaders, body: '{bad' })).status, 400)

    for (const invalidBody of [{}, { price: -500 }, { price: 10_000_000_001 }, { price: '15000000' }, { inStock: 'false' }]) {
      const res = await fetch(`${BASE_URL}/api/admin/products?id=prod-1`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(invalidBody),
      })
      assert.equal(res.status, 400, `Expected 400 for body ${JSON.stringify(invalidBody)}, got ${res.status}`)
    }
  })

  await t.test('TC-E2E-MOB-2: live SEO/GEO readiness warnings in /admin/posts/new', async () => {
    const ctx = await createAuthContext(browser)
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.route('**/api/admin/posts?*', (r) => r.fulfill({ json: { success: true, data: { items: [], total: 0, page: 1, limit: 100 } } }))
    await page.route('**/api/admin/products', (r) => r.fulfill({ json: [{ id: 'p1', name: 'Loa JBL 630', slug: 'loa-jbl-630', category_id: 'c1', brand_id: 'b1', price: 18500000, inStock: true, images: [], features: [], specifications: {} }] }))
    await page.route('**/api/admin/seo/strategy', (r) => r.fulfill({ json: { success: true, data: { keywords: [], ai: { enabled: true, positioning: '', entityFacts: [], services: [], answerGuidelines: [], faqs: [] } } } }))

    try {
      await page.goto(`${BASE_URL}/admin/posts/new`, { waitUntil: 'load' })
      const panel = page.locator('[data-testid="post-readiness-warnings"]')
      await panel.waitFor({ state: 'visible' })
      await page.locator('[data-testid="readiness-warning-meta-title"]').waitFor({ state: 'visible' })
      await page.locator('[data-testid="readiness-warning-meta-description"]').waitFor({ state: 'visible' })
      await page.locator('[data-testid="readiness-warning-missing-related-products"]').waitFor({ state: 'visible' })
      await page.locator('[data-testid="readiness-warning-missing-faqs"]').waitFor({ state: 'visible' })

      const bodyEditor = page.getByLabel('Nội dung Markdown')
      await bodyEditor.fill('$$R = \\frac{8 \\times 8}{8 + 8}$$')
      await page.locator('[data-testid="readiness-warning-raw-latex"]').waitFor({ state: 'visible' })

      await bodyEditor.fill('Phòng 20m², loa 8Ω, ngân sách $500 - $1000.')
      assert.equal(await page.locator('[data-testid="readiness-warning-raw-latex"]').count(), 0)

      await page.getByLabel('Meta title').fill('Hướng dẫn chọn loa bookshelf phòng khách')
      await page.getByLabel('Meta description').fill('Hướng dẫn thực tế cách phối ghép loa bookshelf với ampli theo diện tích phòng và ngân sách tại Tiến Đạt Audio.')
      await page.getByRole('button', { name: 'Thêm FAQ' }).click()
      await page.getByPlaceholder('Câu hỏi').fill('Có hỗ trợ lắp đặt không?')
      await page.getByPlaceholder('Câu trả lời có thể kiểm chứng').fill('Có lắp đặt tại Quảng Ngãi.')
      await page.getByLabel('Sản phẩm liên quan').selectOption(['p1'])

      await panel.locator('[role="status"]').waitFor({ state: 'visible' })
      assert.equal(await panel.locator('[data-testid^="readiness-warning-"]').count(), 0)
      assert.deepEqual(errors, [])
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-MOB-3: analytics dashboard 7d/30d/90d switcher, fallback, delta hygiene, and responsive WCAG AA', async () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]
    const ctx = await createAuthContext(browser, { width: 1280, height: 800 })
    const page = await ctx.newPage()
    const trackingRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().includes('/api/analytics/events') || req.url().includes('clarity.ms')) trackingRequests.push(req.url())
    })

    try {
      await page.goto(`${BASE_URL}/admin/seo/dashboard`, { waitUntil: 'load' })
      assert.equal(await page.locator('[data-testid="dashboard-clarity-link"]').count(), 0)
      assert.equal(await page.getByRole('link', { name: '30 ngày' }).getAttribute('aria-current'), 'page')
      assert.ok((await page.evaluate('document.body.textContent || ""'))?.toString().includes('30 ngày'))

      await page.getByRole('link', { name: '7 ngày' }).click()
      await page.waitForURL(`${BASE_URL}/admin/seo/dashboard?days=7`)
      assert.equal(await page.getByRole('link', { name: '7 ngày' }).getAttribute('aria-current'), 'page')
      assert.ok((await page.evaluate('document.body.textContent || ""'))?.toString().includes('7d'))

      await page.getByRole('link', { name: '90 ngày' }).click()
      await page.waitForURL(`${BASE_URL}/admin/seo/dashboard?days=90`)
      assert.equal(await page.getByRole('link', { name: '90 ngày' }).getAttribute('aria-current'), 'page')
      assert.ok((await page.evaluate('document.body.textContent || ""'))?.toString().includes('90d'))

      await page.goto(`${BASE_URL}/admin/seo/dashboard?days=999`, { waitUntil: 'load' })
      assert.equal(await page.getByRole('link', { name: '30 ngày' }).getAttribute('aria-current'), 'page')

      const bodyText = (await page.evaluate('document.body.textContent || ""')) as string
      assert.ok(!bodyText.includes('NaN') && !bodyText.includes('Infinity'))
      assert.deepEqual(trackingRequests, [])

      for (const vp of viewports) {
        await page.setViewportSize(vp)
        await page.waitForTimeout(150)
        const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
          docOverflow: boolean
          scrollWidth: number
          vw: number
          cardShadows: string[]
          contrastFailures: unknown[]
        }
        assert.equal(audit.docOverflow, false, `Dashboard overflow (${vp.width}): ${audit.scrollWidth} > ${audit.vw}`)
        assert.deepEqual(audit.cardShadows, [])
        assert.deepEqual(audit.contrastFailures, [], `Dashboard contrast failures (${vp.width}): ${JSON.stringify(audit.contrastFailures)}`)
      }
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-MOB-4: catalog filters, inline price/stock edit, and formula-safe CSV download on /admin/products', async () => {
    const products = [
      { id: 'prod-1', name: 'Loa JBL Studio 630', slug: 'loa-jbl-studio-630', category_id: 'c1', category: 'Loa bookshelf', brand_id: 'b1', brand: 'JBL', price: 18500000, inStock: true, description: '', images: [], features: [], specifications: {} },
      { id: 'prod-2', name: 'Amply Denon PMA-600NE', slug: 'amply-denon', category_id: 'c2', category: 'Amply', brand_id: 'b2', brand: 'Denon', price: 11900000, inStock: false, description: '', images: [], features: [], specifications: {} },
      { id: 'prod-3', name: "=CMD|' /C calc'!A0", slug: 'evil-formula', category_id: 'c1', category: 'Loa bookshelf', brand_id: 'b1', brand: 'JBL', price: 5000000, inStock: true, description: '', images: [], features: [], specifications: {} },
    ]
    const putCalls: Array<{ url: string; body: Record<string, unknown> }> = []

    const ctx = await createAuthContext(browser)
    const page = await ctx.newPage()
    await page.route('**/api/admin/categories', (r) => r.fulfill({ json: [{ id: 'c1', name: 'Loa bookshelf' }, { id: 'c2', name: 'Amply' }] }))
    await page.route('**/api/admin/brands', (r) => r.fulfill({ json: [{ id: 'b1', name: 'JBL' }, { id: 'b2', name: 'Denon' }] }))
    await page.route('**/api/admin/products*', async (r) => {
      if (r.request().method() === 'GET') {
        await r.fulfill({ json: products })
        return
      }
      if (r.request().method() === 'PUT') {
        const body = JSON.parse(r.request().postData() || '{}') as Record<string, unknown>
        putCalls.push({ url: r.request().url(), body })
        const id = new URL(r.request().url()).searchParams.get('id')
        const idx = products.findIndex((p) => p.id === id)
        if (idx >= 0) Object.assign(products[idx], body)
        await r.fulfill({ json: products[idx] })
        return
      }
      await r.continue()
    })

    try {
      await page.goto(`${BASE_URL}/admin/products`, { waitUntil: 'load' })
      await page.getByText('Loa JBL Studio 630').waitFor({ state: 'visible' })
      assert.equal(await page.locator('tbody tr').count(), 3)

      // Filter by stock, category, brand, search, then reset
      await page.getByLabel('Lọc tồn kho').selectOption('out_of_stock')
      assert.equal(await page.locator('tbody tr').count(), 1)
      await page.getByRole('button', { name: 'Đặt lại' }).click()
      assert.equal(await page.locator('tbody tr').count(), 3)

      await page.getByLabel('Lọc danh mục').selectOption('c1')
      assert.equal(await page.locator('tbody tr').count(), 2)
      await page.getByLabel('Tìm sản phẩm').fill('studio')
      assert.equal(await page.locator('tbody tr').count(), 1)
      await page.getByRole('button', { name: 'Đặt lại' }).click()
      assert.equal(await page.locator('tbody tr').count(), 3)

      // Empty price disables save button
      const priceInput = page.getByLabel('Giá nhanh Loa JBL Studio 630')
      const savePriceBtn = page.getByRole('button', { name: 'Lưu giá Loa JBL Studio 630' })
      await priceInput.fill('')
      assert.equal(await savePriceBtn.isDisabled(), true)

      await priceInput.fill('19200000')
      assert.equal(await savePriceBtn.isDisabled(), false)
      await savePriceBtn.click()
      await page.locator('.toast-region [role="status"]').first().waitFor({ state: 'visible' })
      assert.deepEqual(putCalls[0].body, { price: 19200000 })
      assert.ok(putCalls[0].url.includes('id=prod-1'))

      // Inline stock toggle
      await page.getByRole('button', { name: 'Chuyển trạng thái Loa JBL Studio 630' }).click()
      await page.waitForTimeout(200)
      assert.deepEqual(putCalls[1].body, { inStock: false })

      // Formula-safe CSV download
      const downloadPromise = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Xuất CSV' }).click()
      const download = await downloadPromise
      assert.match(download.suggestedFilename(), /^tiendataudio-products-\d{4}-\d{2}-\d{2}\.csv$/)
      const filePath = await download.path()
      assert.ok(filePath)
      const csvText = readFileSync(filePath, 'utf8')
      assert.equal(csvText.startsWith('\uFEFF'), true)
      assert.equal(csvText.startsWith('\uFEFF\uFEFF'), false)
      assert.ok(csvText.includes("'=CMD|' /C calc'!A0"), `CSV formula not neutralized: ${csvText}`)

      for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
        await page.setViewportSize(vp)
        await page.waitForTimeout(150)
        const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
          docOverflow: boolean
          scrollWidth: number
          vw: number
          cardShadows: string[]
          contrastFailures: unknown[]
        }
        assert.equal(audit.docOverflow, false, `Products overflow (${vp.width}): ${audit.scrollWidth} > ${audit.vw}`)
        assert.deepEqual(audit.cardShadows, [])
        assert.deepEqual(audit.contrastFailures, [], `Products contrast failures (${vp.width}): ${JSON.stringify(audit.contrastFailures)}`)
      }
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-MOB-5: quote builder calculations, Zalo clipboard + fallback, @media print, and storefront isolation', async () => {
    const ctx = await createAuthContext(browser)
    const page = await ctx.newPage()
    await page.addInitScript(`
      window.__copiedText = '';
      window.__printCalls = 0;
      window.print = () => { window.__printCalls += 1; };
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (window.__failClipboard) throw new DOMException('Denied', 'NotAllowedError');
            window.__copiedText = text;
          }
        }
      });
    `)
    await page.route('**/api/admin/products', (r) => r.fulfill({
      json: [{ id: 'p1', name: 'Loa JBL Studio 630', slug: 'loa-jbl-630', price: 18500000, inStock: true, brand: 'JBL', category: 'Loa' }],
    }))
    await page.route('**/api/admin/combos', (r) => r.fulfill({
      json: { combos: [
        { id: 'cb1', title: 'Combo Karaoke Cơ Bản', comboPrice: 12000000, contentType: 'combo', status: 'active' },
        { id: 'cb2', title: 'Combo Liên Hệ', contentType: 'combo', status: 'active' },
      ] },
    }))

    try {
      await page.goto(`${BASE_URL}/admin/quotes`, { waitUntil: 'load' })
      await page.getByText('Loa JBL Studio 630').waitFor({ state: 'visible' })
      const activeNav = await page.evaluate(`Array.from(document.querySelectorAll('.admin-nav-item.active')).map((el) => el.getAttribute('href'))`)
      assert.deepEqual(activeNav, ['/admin/quotes'])
      assert.equal(await page.locator('.admin-breadcrumb-current').textContent(), 'Báo giá nhanh')

      await page.getByRole('button', { name: 'Thêm Loa JBL Studio 630' }).click()
      await page.getByRole('button', { name: 'Thêm Combo Karaoke Cơ Bản' }).click()
      await page.getByLabel('Số lượng Loa JBL Studio 630').fill('2')

      await page.getByLabel('Kiểu chiết khấu').selectOption('percent')
      await page.getByLabel('Giá trị chiết khấu').fill('10')
      assert.ok((await page.locator('.quote-print-sheet').textContent())?.includes('44.100.000'))

      await page.getByLabel('Kiểu chiết khấu').selectOption('vnd')
      await page.getByLabel('Giá trị chiết khấu').fill('1000000')
      assert.ok((await page.locator('.quote-print-sheet').textContent())?.includes('48.000.000'))

      await page.getByLabel('Tên khách hàng').fill('Anh Minh')
      await page.getByLabel('Ghi chú phòng & lắp đặt').fill('Phòng khách 28m2')

      // Clipboard success
      await page.getByRole('button', { name: 'Sao chép tin nhắn Zalo' }).click()
      await page.locator('.toast-region [role="status"]').first().waitFor({ state: 'visible' })
      const copied = (await page.evaluate('window.__copiedText')) as string
      assert.ok(copied.includes('Anh Minh') && copied.includes('Phòng khách 28m2') && copied.includes('48.000.000'))

      // Clipboard denied fallback
      await page.evaluate('window.__failClipboard = true')
      await page.getByRole('button', { name: 'Sao chép tin nhắn Zalo' }).click()
      const fallbackArea = page.locator('[data-testid="quote-zalo-fallback"]')
      await fallbackArea.waitFor({ state: 'visible' })
      const fallbackVal = await fallbackArea.inputValue()
      assert.ok(fallbackVal.includes('Anh Minh') && fallbackVal.includes('48.000.000'))

      // Print spy + empirical @media print
      await page.getByRole('button', { name: 'In báo giá / Lưu PDF' }).click()
      assert.equal(await page.evaluate('window.__printCalls'), 1)

      await page.emulateMedia({ media: 'print' })
      const printStyles = await page.evaluate(`(() => {
        const sidebar = document.querySelector('.admin-sidebar');
        const topbar = document.querySelector('.admin-topbar');
        const noPrint = document.querySelector('.admin-no-print');
        const mainWrap = document.querySelector('.admin-main-wrap');
        const sheet = document.querySelector('.quote-print-sheet');
        return {
          sidebarDisplay: sidebar ? getComputedStyle(sidebar).display : '',
          topbarDisplay: topbar ? getComputedStyle(topbar).display : '',
          noPrintDisplay: noPrint ? getComputedStyle(noPrint).display : '',
          mainMarginLeft: mainWrap ? getComputedStyle(mainWrap).marginLeft : '',
          sheetDisplay: sheet ? getComputedStyle(sheet).display : '',
        };
      })()`) as { sidebarDisplay: string; topbarDisplay: string; noPrintDisplay: string; mainMarginLeft: string; sheetDisplay: string }
      assert.equal(printStyles.sidebarDisplay, 'none')
      assert.equal(printStyles.topbarDisplay, 'none')
      assert.equal(printStyles.noPrintDisplay, 'none')
      assert.equal(printStyles.mainMarginLeft, '0px')
      assert.notEqual(printStyles.sheetDisplay, 'none')
      await page.emulateMedia({ media: 'screen' })

      for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
        await page.setViewportSize(vp)
        await page.waitForTimeout(150)
        const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
          docOverflow: boolean
          scrollWidth: number
          vw: number
          cardShadows: string[]
          contrastFailures: unknown[]
        }
        assert.equal(audit.docOverflow, false, `Quotes overflow (${vp.width}): ${audit.scrollWidth} > ${audit.vw}`)
        assert.deepEqual(audit.cardShadows, [])
        assert.deepEqual(audit.contrastFailures, [], `Quotes contrast failures (${vp.width}): ${JSON.stringify(audit.contrastFailures)}`)
      }

      // SPA navigate to / -> zero CSS leak
      await page.locator('aside a[href="/"]').click()
      await page.waitForURL(`${BASE_URL}/`)
      const leaked = await page.evaluate(`Boolean(document.querySelector('.admin-ui-scope'))`)
      assert.equal(leaked, false)
    } finally {
      await ctx.close()
    }
  })
})
