import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3195'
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

const MOCK_LEADS = [
  {
    id: 'lead-1',
    name: 'Nguyễn Tuấn Hùng',
    phone: '0934.995.657',
    email: 'hung@example.com',
    interest: 'Dàn karaoke gia đình',
    budget: '25 triệu',
    message: 'Cần lắp phòng 25m2 tại Quảng Ngãi.',
    status: 'new',
    source: 'website',
    createdAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'lead-2',
    name: 'Nguyễn Văn Trung',
    phone: '+84 934 995 657',
    interest: 'Loa bookshelf nghe nhạc',
    budget: '15 triệu',
    message: 'Nhắn Zalo tư vấn phối ghép.',
    status: 'contacted',
    source: 'website',
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'lead-3',
    name: 'Spam Test',
    phone: '123',
    interest: 'Khác',
    message: 'Số điện thoại không hợp lệ.',
    status: 'closed',
    source: 'website',
    createdAt: '2026-12-15T10:00:00.000Z',
  },
]

const MOCK_PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Loa JBL Studio 630',
    slug: 'loa-jbl-studio-630',
    category_id: 'cat-1',
    category: 'Loa bookshelf',
    brand_id: 'brand-1',
    brand: 'JBL',
    price: 18500000,
    description: 'Loa nghe nhạc phòng vừa.',
    inStock: true,
    images: [],
    features: [],
    specifications: {},
  },
  {
    id: 'prod-2',
    name: 'Amply Denon PMA-600NE',
    slug: 'amply-denon-pma-600ne',
    category_id: 'cat-1',
    category: 'Amply',
    brand_id: 'brand-1',
    brand: 'Denon',
    price: 11900000,
    description: 'Amply tích hợp DAC.',
    inStock: false,
    images: [],
    features: [],
    specifications: {},
  },
]

const MOCK_CATEGORIES = [{ id: 'cat-1', name: 'Loa bookshelf', slug: 'loa-bookshelf', description: 'Loa phòng khách' }]
const MOCK_BRANDS = [{ id: 'brand-1', name: 'JBL', slug: 'jbl', description: 'Mỹ', logo: '', country: 'US', featured: true, sortOrder: 1 }]
const MOCK_POSTS = {
  items: [
    {
      id: 'post-1',
      title: 'Cách chọn loa bookshelf',
      slug: 'cach-chon-loa-bookshelf',
      excerpt: 'Hướng dẫn phối ghép thực tế.',
      bodyMarkdown: '## Nội dung',
      category: 'Kiến thức âm thanh',
      tags: ['loa'],
      author: 'Tiến Đạt Audio',
      reviewer: 'Admin',
      featuredImage: '',
      gallery: [],
      primaryKeywordId: 'kw-1',
      keywordIds: ['kw-1'],
      relatedProductIds: ['prod-1'],
      relatedPostIds: [],
      faqs: [],
      seo: { metaTitle: 'Chọn loa', metaDescription: 'Hướng dẫn', canonicalPath: '', ogTitle: '', ogDescription: '', ogImage: '', noIndex: false },
      status: 'published',
      scheduledAt: null,
      publishedAt: '2026-12-10T10:00:00.000Z',
      archivedAt: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
      version: 2,
      readingTime: 5,
    },
  ],
  total: 1,
  page: 1,
  limit: 100,
}

const MOCK_SOCIAL_POSTS = {
  items: [
    {
      id: 'soc-1',
      contentType: 'social',
      postType: 'native',
      title: 'Bàn giao dàn nghe nhạc Quảng Ngãi',
      slug: 'ban-giao-dan-nghe-nhac',
      excerpt: 'Phối ghép phòng 25m2.',
      text: 'Cảm ơn anh khách đã tin tưởng.',
      category: 'Công trình',
      tags: ['quang-ngai'],
      mentions: [],
      author: { displayName: 'Tiến Đạt Audio', avatarUrl: '', verified: true },
      media: [],
      links: [],
      facebookSourceUrl: '',
      facebookEmbedUrl: '',
      relatedProductIds: [],
      relatedArticleIds: [],
      relatedProjectIds: [],
      seo: { metaTitle: '', metaDescription: '', canonicalPath: '', ogTitle: '', ogDescription: '', ogImage: '', noIndex: false },
      status: 'published',
      scheduledAt: null,
      publishedAt: '2026-12-14T10:00:00.000Z',
      archivedAt: null,
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
      version: 1,
    },
  ],
  total: 1,
  page: 1,
  limit: 30,
}

const MOCK_SEO_CONFIG = {
  keywords: [
    {
      id: 'kw-1',
      term: 'loa bookshelf quảng ngãi',
      intent: 'local',
      targetPage: '/products',
      cluster: 'loa',
      priority: 'high',
      notes: 'Trang đích chính',
      brief: { audience: 'Người chơi mới', angle: 'Thực tế', questions: [], secondaryTerms: [], callToAction: '' },
      isActive: true,
      updatedAt: '2026-12-10T10:00:00.000Z',
    },
  ],
  ai: {
    enabled: true,
    positioning: 'Showroom âm thanh tại Quảng Ngãi.',
    entityFacts: ['Thành lập lâu năm'],
    services: ['Tư vấn phối ghép'],
    answerGuidelines: ['Dựa trên thông số thực'],
    faqs: [{ id: 'faq-1', question: 'Có lắp đặt tận nơi không?', answer: 'Có tại Quảng Ngãi.' }],
  },
}

const MOCK_PROFILE = {
  name: 'Tiến Đạt Audio',
  alternateName: 'Tiến Đạt Audio Quảng Ngãi',
  description: 'Thiết bị âm thanh chính hãng.',
  siteUrl: 'https://tiendataudioquangngai.id.vn',
  logo: '/images/icon-192x192.png',
  phone: '0934995657',
  email: 'info@tiendataudioquangngai.id.vn',
  address: {
    formatted: 'Quảng Ngãi',
    streetAddress: 'Trung tâm TP',
    addressLocality: 'Quảng Ngãi',
    addressRegion: 'Quảng Ngãi',
    addressCountry: 'VN',
  },
  businessHours: ['08:00 - 20:00'],
  areaServed: ['Quảng Ngãi'],
  services: ['Tư vấn âm thanh'],
  socialLinks: ['https://facebook.com/tiendataudio'],
  mapEmbedUrl: '',
  mapUrl: '',
}

async function installAdminApiMocks(page: Page) {
  await page.route('**/api/admin/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const pathname = url.pathname
    if (pathname === '/api/admin/contacts' && req.method() === 'GET') {
      await route.fulfill({ json: { data: MOCK_LEADS } })
      return
    }
    if (pathname === '/api/admin/products' && req.method() === 'GET') {
      await route.fulfill({ json: MOCK_PRODUCTS })
      return
    }
    if (pathname === '/api/admin/categories' && req.method() === 'GET') {
      await route.fulfill({ json: MOCK_CATEGORIES })
      return
    }
    if (pathname === '/api/admin/brands' && req.method() === 'GET') {
      await route.fulfill({ json: MOCK_BRANDS })
      return
    }
    if (pathname === '/api/admin/posts' && req.method() === 'GET') {
      await route.fulfill({ json: { success: true, data: MOCK_POSTS } })
      return
    }
    if (pathname === '/api/admin/social-posts' && req.method() === 'GET') {
      await route.fulfill({ json: { success: true, data: MOCK_SOCIAL_POSTS } })
      return
    }
    if (pathname === '/api/admin/seo/strategy' && req.method() === 'GET') {
      await route.fulfill({ json: { success: true, data: MOCK_SEO_CONFIG } })
      return
    }
    if (pathname === '/api/admin/seo/insights' && req.method() === 'GET') {
      await route.fulfill({ json: { success: true, data: { uncoveredKeywords: [], cannibalizedKeywords: [], orphanPosts: [] } } })
      return
    }
    if (pathname === '/api/admin/business-profile' && req.method() === 'GET') {
      await route.fulfill({ json: { success: true, data: MOCK_PROFILE } })
      return
    }
    await route.continue()
  })
}

async function createAuthContext(browser: Browser, viewport: { width: number; height: number }, theme: 'light' | 'dark'): Promise<BrowserContext> {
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
  await ctx.addInitScript(`try { localStorage.setItem('sonic_theme_mode_v2', '${theme}'); } catch {}`)
  return ctx
}

const CONTRAST_AND_OVERFLOW_SCRIPT = `(() => {
  const vw = window.innerWidth;
  const docOverflow = document.documentElement.scrollWidth > vw + 1;

  function isClipped(el) {
    let cur = el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = getComputedStyle(cur);
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
        if (cur.getBoundingClientRect().right <= vw + 1) return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  const overflowingEls = [];
  for (const el of document.querySelectorAll('main *, header *')) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.right > vw + 1 && !isClipped(el)) {
      overflowingEls.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 60), right: Math.round(rect.right), vw });
      if (overflowingEls.length >= 5) break;
    }
  }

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
  const nodes = document.querySelectorAll('main h1, main h2, main h3, main p, main span, main a, main th, main td, main button, main label, header a, header span, aside a, aside span, aside p');
  for (const el of nodes) {
    const text = (el.textContent || '').trim();
    if (!text || el.children.length > 0) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0 || rect.right <= 0 || rect.left >= vw) continue;
    const r = ratio(toRgb(style.color), effBg(el));
    if (r < 4.5) {
      contrastFailures.push({ text: text.slice(0, 40), ratio: Number(r.toFixed(2)), color: style.color, bg: effBg(el) });
      if (contrastFailures.length >= 10) break;
    }
  }

  return { docOverflow, scrollWidth: document.documentElement.scrollWidth, vw, overflowingEls, contrastFailures };
})()`

test('Soft Neutral Admin UI E2E verification suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-SNA-1: Soft Neutral login page on light & dark stored theme with password toggle and 401 alert', async () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]
    for (const theme of ['light', 'dark'] as const) {
      for (const viewport of viewports) {
        const ctx = await browser.newContext({ viewport })
        await ctx.addInitScript(`try { localStorage.setItem('sonic_theme_mode_v2', '${theme}'); } catch {}`)
        const page = await ctx.newPage()
        await page.route('**/api/admin/login', async (route) => {
          if (route.request().method() === 'POST') {
            await route.fulfill({ status: 401, json: { error: 'Sai mật khẩu' } })
            return
          }
          await route.continue()
        })

        try {
          await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'load' })
          await page.waitForFunction(`document.documentElement.dataset.theme === '${theme}'`, null, { timeout: 5000 })
          const styles = await page.evaluate(`(() => {
            const shell = document.querySelector('.admin-login-page');
            const card = document.querySelector('.admin-login-card');
            const input = document.querySelector('input[autocomplete="username"]');
            return {
              shellBg: shell ? getComputedStyle(shell).backgroundColor : '',
              cardBg: card ? getComputedStyle(card).backgroundColor : '',
              inputBorder: input ? getComputedStyle(input).borderTopColor : '',
              hasThemeToggle: Boolean(document.querySelector('[aria-label*="chế độ"]')),
            };
          })()`) as { shellBg: string; cardBg: string; inputBorder: string; hasThemeToggle: boolean }

          assert.equal(styles.shellBg, 'rgb(249, 250, 251)', `Login canvas mismatch (${theme}/${viewport.width})`)
          assert.equal(styles.cardBg, 'rgb(255, 255, 255)', `Login card bg mismatch (${theme}/${viewport.width})`)
          assert.equal(styles.inputBorder, 'rgb(107, 114, 128)', `Login input border mismatch (${theme}/${viewport.width})`)
          assert.equal(styles.hasThemeToggle, false, 'Login must not render ThemeToggle')

          if (viewport.width === 1280 && theme === 'dark') {
            const pwInput = page.locator('input[autocomplete="current-password"]')
            assert.equal(await pwInput.getAttribute('type'), 'password')
            await page.getByRole('button', { name: 'Hiện mật khẩu' }).click()
            assert.equal(await pwInput.getAttribute('type'), 'text')
            await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click()
            assert.equal(await pwInput.getAttribute('type'), 'password')

            await page.locator('input[autocomplete="username"]').fill('admin')
            await pwInput.fill('wrong-pass')
            await page.getByRole('button', { name: 'Đăng nhập' }).click()
            const alert = page.locator('main [role="alert"]')
            await alert.waitFor({ state: 'visible' })
            assert.ok((await alert.textContent())?.includes('Sai mật khẩu'))
          }

          const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
            docOverflow: boolean
            scrollWidth: number
            vw: number
            overflowingEls: unknown[]
            contrastFailures: unknown[]
          }
          assert.equal(audit.docOverflow, false, `Login overflow (${theme}/${viewport.width}): ${audit.scrollWidth} > ${audit.vw}`)
          assert.deepEqual(audit.overflowingEls, [], `Login overflowing els (${theme}/${viewport.width}): ${JSON.stringify(audit.overflowingEls)}`)
          assert.deepEqual(audit.contrastFailures, [], `Login contrast failures (${theme}/${viewport.width}): ${JSON.stringify(audit.contrastFailures)}`)
        } finally {
          await ctx.close()
        }
      }
    }
  })

  await t.test('TC-E2E-SNA-2: shell tokens, zero shadows, nav active precision, contrast, overflow, and mobile drawer', async () => {
    const routes = [
      '/admin',
      '/admin/contacts',
      '/admin/products',
      '/admin/categories',
      '/admin/brands',
      '/admin/posts',
      '/admin/social-posts',
      '/admin/seo/dashboard',
      '/admin/seo/strategy',
      '/admin/settings',
    ]
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]

    for (const routePath of routes) {
      for (const viewport of viewports) {
        const ctx = await createAuthContext(browser, viewport, 'dark')
        const page = await ctx.newPage()
        await installAdminApiMocks(page)
        const runtimeErrors: string[] = []
        page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
        page.on('response', (res) => {
          if (res.status() >= 400) runtimeErrors.push(`http ${res.status()}: ${res.url()}`)
        })
        page.on('console', (msg) => {
          if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
        })

        try {
          const res = await page.goto(`${BASE_URL}${routePath}`, { waitUntil: 'load' })
          assert.equal(res?.status(), 200, `Expected 200 on ${routePath} (${viewport.width})`)
          await page.waitForFunction(`document.documentElement.dataset.theme === 'dark'`, null, { timeout: 5000 })
          await page.waitForTimeout(250)

          const chrome = await page.evaluate(`(() => {
            const portal = document.querySelector('.admin-portal');
            const sidebar = document.querySelector('.admin-sidebar');
            const topbar = document.querySelector('.admin-topbar');
            const activeNavs = Array.from(document.querySelectorAll('.admin-nav-item.active')).map((el) => el.getAttribute('href'));
            const cardShadows = Array.from(document.querySelectorAll('.card, .stat-card')).map((el) => getComputedStyle(el).boxShadow).filter((s) => s !== 'none');
            return {
              portalBg: portal ? getComputedStyle(portal).backgroundColor : '',
              sidebarBg: sidebar ? getComputedStyle(sidebar).backgroundColor : '',
              sidebarBorder: sidebar ? getComputedStyle(sidebar).borderRightColor : '',
              topbarBg: topbar ? getComputedStyle(topbar).backgroundColor : '',
              activeNavs,
              cardShadows,
            };
          })()`) as {
            portalBg: string
            sidebarBg: string
            sidebarBorder: string
            topbarBg: string
            activeNavs: string[]
            cardShadows: string[]
          }

          assert.equal(chrome.portalBg, 'rgb(249, 250, 251)', `Portal bg mismatch on ${routePath}`)
          assert.equal(chrome.sidebarBg, 'rgb(255, 255, 255)', `Sidebar bg mismatch on ${routePath}`)
          assert.equal(chrome.sidebarBorder, 'rgb(229, 231, 235)', `Sidebar border mismatch on ${routePath}`)
          assert.equal(chrome.topbarBg, 'rgb(255, 255, 255)', `Topbar bg mismatch on ${routePath}`)
          assert.deepEqual(chrome.cardShadows, [], `Cards must have zero box-shadow on ${routePath}`)

          if (routePath === '/admin/seo/dashboard') {
            assert.deepEqual(chrome.activeNavs, ['/admin/seo/dashboard'], `Expected exact 1 active nav on dashboard, got ${JSON.stringify(chrome.activeNavs)}`)
          }

          if (routePath === '/admin' && viewport.width === 390) {
            const initialVis = await page.evaluate(`getComputedStyle(document.querySelector('.admin-sidebar')).visibility`)
            assert.equal(initialVis, 'hidden', 'Closed mobile sidebar must be visibility: hidden')
            await page.getByRole('button', { name: 'Mở menu' }).click()
            await page.waitForTimeout(260)
            const openVis = await page.evaluate(`getComputedStyle(document.querySelector('.admin-sidebar')).visibility`)
            assert.equal(openVis, 'visible', 'Open mobile sidebar must be visibility: visible')
            await page.keyboard.press('Escape')
            await page.waitForTimeout(260)
            const closedVis = await page.evaluate(`getComputedStyle(document.querySelector('.admin-sidebar')).visibility`)
            assert.equal(closedVis, 'hidden', 'Mobile sidebar must close on Escape')
          }

          const audit = await page.evaluate(CONTRAST_AND_OVERFLOW_SCRIPT) as {
            docOverflow: boolean
            scrollWidth: number
            vw: number
            overflowingEls: unknown[]
            contrastFailures: unknown[]
          }
          assert.equal(audit.docOverflow, false, `Overflow on ${routePath} (${viewport.width}): ${audit.scrollWidth} > ${audit.vw}`)
          assert.deepEqual(audit.overflowingEls, [], `Overflowing els on ${routePath} (${viewport.width}): ${JSON.stringify(audit.overflowingEls)}`)
          assert.deepEqual(audit.contrastFailures, [], `Contrast failures on ${routePath} (${viewport.width}): ${JSON.stringify(audit.contrastFailures)}`)
          assert.deepEqual(runtimeErrors, [], `Runtime errors on ${routePath} (${viewport.width}): ${runtimeErrors.join('; ')}`)
        } finally {
          await ctx.close()
        }
      }
    }
  })

  await t.test('TC-E2E-SNA-3: CRM /admin/contacts tabs, search, duplicate badge, sanitized tel/zalo, detail modal, and PUT + toast', async () => {
    const ctx = await createAuthContext(browser, { width: 1280, height: 800 }, 'light')
    const page = await ctx.newPage()
    const putPayloads: Array<{ id?: string; status?: string }> = []
    await installAdminApiMocks(page)
    await page.route('**/api/admin/contacts', async (route) => {
      if (route.request().method() === 'PUT') {
        const body = JSON.parse(route.request().postData() || '{}') as { id?: string; status?: string }
        putPayloads.push(body)
        await route.fulfill({ json: { data: { ...MOCK_LEADS[0], ...body } } })
        return
      }
      await route.fallback()
    })

    try {
      await page.goto(`${BASE_URL}/admin/contacts`, { waitUntil: 'load' })
      await page.getByText('Nguyễn Tuấn Hùng').waitFor({ state: 'visible' })

      const duplicateBadges = await page.locator('[data-testid="duplicate-phone-badge"]').count()
      assert.equal(duplicateBadges, 2, 'Expected duplicate badge only on the 2 valid matching leads')
      assert.equal(await page.locator('a[href="tel:0934995657"]').count(), 2)
      assert.equal(await page.locator('a[href="https://zalo.me/0934995657"][rel*="noopener"]').count(), 2)
      assert.equal(await page.locator('a[href*="zalo.me/123"]').count(), 0)

      await page.getByRole('button', { name: /Mới/ }).click()
      assert.equal(await page.locator('tbody tr').count(), 1)

      const searchInput = page.getByPlaceholder(/Tìm tên, SĐT/i)
      await searchInput.fill('khong-ton-tai-xyz')
      await page.locator('.state-card').waitFor({ state: 'visible' })
      await page.locator('.state-card').getByRole('button', { name: 'Đặt lại bộ lọc' }).click()
      assert.equal(await page.locator('tbody tr').count(), 3)

      const detailBtn = page.getByRole('button', { name: /Chi tiết Nguyễn Tuấn Hùng/i })
      await detailBtn.click()
      const dialog = page.locator('[role="dialog"][aria-modal="true"]')
      await dialog.waitFor({ state: 'visible' })
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      const focusedLabel = await page.evaluate(`document.activeElement?.getAttribute('aria-label') || ''`)
      assert.equal(focusedLabel, 'Chi tiết Nguyễn Tuấn Hùng')

      await page.getByLabel('Trạng thái của Nguyễn Tuấn Hùng').selectOption('qualified')
      await page.locator('.toast-region [role="status"]').waitFor({ state: 'visible' })
      assert.deepEqual(putPayloads, [{ id: 'lead-1', status: 'qualified' }])
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-SNA-4: AdminDialog focus trap, Escape cancel, confirm DELETE, and zero native dialogs on /admin/products', async () => {
    const ctx = await createAuthContext(browser, { width: 1280, height: 800 }, 'light')
    const page = await ctx.newPage()
    page.on('dialog', () => {
      throw new Error('Native dialog forbidden')
    })
    const deletedIds: string[] = []
    await installAdminApiMocks(page)
    await page.route('**/api/admin/products?*', async (route) => {
      if (route.request().method() === 'DELETE') {
        const id = new URL(route.request().url()).searchParams.get('id') || ''
        deletedIds.push(id)
        await route.fulfill({ json: { ok: true } })
        return
      }
      await route.fallback()
    })

    try {
      await page.goto(`${BASE_URL}/admin/products`, { waitUntil: 'load' })
      await page.getByText('Loa JBL Studio 630').waitFor({ state: 'visible' })

      const deleteBtn = page.getByRole('button', { name: 'Xóa Loa JBL Studio 630' })
      await deleteBtn.click()
      const dialog = page.locator('[role="alertdialog"][aria-modal="true"]')
      await dialog.waitFor({ state: 'visible' })

      const initialInDialog = await page.evaluate(`Boolean(document.activeElement?.closest('[role="alertdialog"]'))`)
      assert.equal(initialInDialog, true, 'Initial focus must sit inside alertdialog')

      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab')
        const inside = await page.evaluate(`Boolean(document.activeElement?.closest('[role="alertdialog"]'))`)
        assert.equal(inside, true, `Focus escaped on Tab #${i + 1}`)
      }
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Shift+Tab')
        const inside = await page.evaluate(`Boolean(document.activeElement?.closest('[role="alertdialog"]'))`)
        assert.equal(inside, true, `Focus escaped on Shift+Tab #${i + 1}`)
      }

      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.deepEqual(deletedIds, [], 'Escape must cancel without sending DELETE')
      const restoredLabel = await page.evaluate(`document.activeElement?.getAttribute('aria-label') || ''`)
      assert.equal(restoredLabel, 'Xóa Loa JBL Studio 630')

      await deleteBtn.click()
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByRole('button', { name: 'Xóa sản phẩm' }).click()
      await dialog.waitFor({ state: 'hidden' })
      await page.locator('.toast-region [role="status"]').waitFor({ state: 'visible' })
      assert.deepEqual(deletedIds, ['prod-1'])
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-SNA-5: SPA navigation from /admin to public storefront / leaks zero admin CSS', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const ctx = await createAuthContext(browser, { width: 1280, height: 800 }, theme)
      const page = await ctx.newPage()
      await installAdminApiMocks(page)
      const runtimeErrors: string[] = []
      page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
      page.on('console', (msg) => {
        if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
      })

      try {
        await page.goto(`${BASE_URL}/admin`, { waitUntil: 'load' })
        await page.locator('.admin-ui-scope').waitFor({ state: 'visible' })
        await page.locator('aside a[href="/"]').click()
        await page.waitForURL(`${BASE_URL}/`)
        await page.waitForTimeout(300)

        const check = await page.evaluate(`(() => {
          return {
            hasAdminScope: Boolean(document.querySelector('.admin-ui-scope')),
            theme: document.documentElement.dataset.theme,
            sonicCanvas: getComputedStyle(document.documentElement).getPropertyValue('--sonic-canvas').trim(),
            bodyBg: getComputedStyle(document.body).backgroundColor,
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          };
        })()`) as { hasAdminScope: boolean; theme: string; sonicCanvas: string; bodyBg: string; overflow: boolean }

        assert.equal(check.hasAdminScope, false, 'Public storefront must not keep .admin-ui-scope')
        assert.equal(check.theme, theme)
        const expectedBg = theme === 'light' ? 'rgb(244, 246, 248)' : 'rgb(8, 8, 8)'
        assert.equal(check.bodyBg, expectedBg, `Storefront body background leaked (${theme}): ${check.bodyBg}`)
        assert.equal(check.overflow, false, `Storefront overflow (${theme})`)
        assert.deepEqual(runtimeErrors, [], `Storefront runtime errors (${theme}): ${runtimeErrors.join('; ')}`)
      } finally {
        await ctx.close()
      }
    }
  })
})
