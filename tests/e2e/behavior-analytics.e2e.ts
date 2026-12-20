import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3196'
const SESSION_SECRET = process.env.TEST_SESSION_SECRET || 'e2e-local-secret-only'
const ARTICLE_PATH = '/kien-thuc/cach-chon-loa-phu-hop-cho-khong-gian-nghe-nhac-tai-gia'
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

test('Behavior analytics, lazy Clarity, and upgraded admin dashboard E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-BEH-1: scroll depth deduplicates 25/50/75/100, engaged_time flushes once (>=5s) with accurate SPA path', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()

    const captured: Array<{ status: number; payload: Record<string, unknown> }> = []
    await page.route('**/api/analytics/events', async (route) => {
      const req = route.request()
      if (req.method() !== 'POST') {
        await route.continue()
        return
      }
      const raw = req.postData() || req.postDataBuffer()?.toString('utf8') || ''
      let payload: Record<string, unknown> = {}
      try {
        payload = raw ? JSON.parse(raw) : {}
      } catch {
        payload = {}
      }
      const res = await route.fetch()
      captured.push({ status: res.status(), payload })
      await route.fulfill({ response: res })
    })

    try {
      await page.goto(`${BASE_URL}${ARTICLE_PATH}`, { waitUntil: 'networkidle' })
      const startTime = Date.now()

      const scrollable = await page.evaluate(`Math.max(0, document.documentElement.scrollHeight - window.innerHeight)`) as number
      assert.ok(scrollable > 200, `Expected scrollable article page, got ${scrollable}px`)

      // Step through 25%, 50%, 75%, 100%, then bounce back up and down to verify deduplication
      for (const ratio of [0.27, 0.52, 0.77, 1, 0.1, 1]) {
        await page.evaluate(`window.scrollTo(0, Math.round(${scrollable} * ${ratio}))`)
        await page.waitForTimeout(180)
      }

      // Ensure at least 5.4s visible time on article before triggering visibilitychange hidden
      const remainingMs = 5400 - (Date.now() - startTime)
      if (remainingMs > 0) await page.waitForTimeout(remainingMs)

      await page.evaluate(`(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      })()`)
      await page.waitForTimeout(250)

      // Navigate via SPA link to /products (triggers cleanup effect on article) and leave quickly (< 5s)
      const productsLink = page.locator('a[href="/products"]').first()
      await Promise.all([
        page.waitForURL(`${BASE_URL}/products`),
        productsLink.click(),
      ])
      await page.waitForTimeout(400)

      // Return to /about to trigger /products cleanup
      await page.evaluate(`(() => {
        const link = document.querySelector('a[href="/about"]');
        if (link) link.click();
      })()`)
      await page.waitForTimeout(350)

      for (const evt of captured) {
        assert.equal(evt.status, 202, `Unexpected non-202 event: ${JSON.stringify(evt)}`)
      }

      const scrollEvents = captured
        .filter((e) => e.payload.type === 'scroll_depth' && e.payload.path === ARTICLE_PATH)
        .map((e) => Number(e.payload.scrollPercent))
      assert.deepEqual(scrollEvents, [25, 50, 75, 100], `Expected exact deduplicated scroll milestones, got ${JSON.stringify(scrollEvents)}`)

      const articleEngaged = captured.filter((e) => e.payload.type === 'engaged_time' && e.payload.path === ARTICLE_PATH)
      assert.equal(articleEngaged.length, 1, `Expected exactly 1 engaged_time event for article, got ${JSON.stringify(articleEngaged)}`)
      const engagedSec = Number(articleEngaged[0].payload.engagedSeconds)
      assert.ok(Number.isInteger(engagedSec) && engagedSec >= 5 && engagedSec <= 30, `Invalid engagedSeconds: ${engagedSec}`)

      const productsEngaged = captured.filter((e) => e.payload.type === 'engaged_time' && e.payload.path === '/products')
      assert.equal(productsEngaged.length, 0, `Short stay on /products should emit 0 engaged_time events, got ${JSON.stringify(productsEngaged)}`)
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-BEH-2: zero Clarity requests when unset and strict server boundary codes', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const clarityRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().includes('clarity.ms')) clarityRequests.push(req.url())
    })

    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      await page.mouse.move(100, 100)
      await page.keyboard.press('Tab')
      await page.evaluate('window.scrollTo(0, 300)')
      await page.waitForTimeout(3500)

      const clarityScripts = await page.locator('script[src*="clarity.ms"]').count()
      assert.equal(clarityScripts, 0, 'Expected 0 clarity.ms script tags when NEXT_PUBLIC_CLARITY_ID is unset')
      assert.deepEqual(clarityRequests, [], `Expected 0 clarity.ms requests, got ${clarityRequests.join(', ')}`)
    } finally {
      await context.close()
    }

    const post = (body: Record<string, unknown>, origin = 'https://tiendataudioquangngai.id.vn') =>
      fetch(`${BASE_URL}/api/analytics/events`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          'x-forwarded-host': 'tiendataudioquangngai.id.vn',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify(body),
      })

    const shareRes = await post({ type: 'social_share', sessionId: 'beh-e2e', path: '/bai-viet/demo' })
    assert.equal(shareRes.status, 202)
    assert.equal(((await shareRes.json()) as { accepted: boolean }).accepted, true)

    const missingScrollRes = await post({ type: 'scroll_depth', sessionId: 'beh-e2e', path: '/' })
    assert.equal(missingScrollRes.status, 400)
    assert.deepEqual(await missingScrollRes.json(), { accepted: false })

    const zeroEngagedRes = await post({ type: 'engaged_time', sessionId: 'beh-e2e', path: '/', engagedSeconds: 0 })
    assert.equal(zeroEngagedRes.status, 400)
    assert.deepEqual(await zeroEngagedRes.json(), { accepted: false })

    const highEngagedRes = await post({ type: 'engaged_time', sessionId: 'beh-e2e', path: '/', engagedSeconds: 2000 })
    assert.equal(highEngagedRes.status, 400)
    assert.deepEqual(await highEngagedRes.json(), { accepted: false })

    const adminPathRes = await post({ type: 'page_view', sessionId: 'beh-e2e', path: '/admin/seo/dashboard' })
    assert.equal(adminPathRes.status, 400)
    assert.deepEqual(await adminPathRes.json(), { accepted: false })

    const spoofRes = await post({ type: 'social_share', sessionId: 'beh-e2e', path: '/' }, 'https://evil.example')
    assert.equal(spoofRes.status, 403)
    assert.deepEqual(await spoofRes.json(), { accepted: false })
  })

  await t.test('TC-E2E-BEH-3: admin routes emit zero analytics, enforce auth, and render responsive WCAG AA dashboard in light & dark modes', async () => {
    // 1. Unauthenticated redirect to /admin/login with zero tracking
    const unauthContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const unauthPage = await unauthContext.newPage()
    const unauthAnalytics: string[] = []
    unauthPage.on('request', (req) => {
      if (req.url().includes('/api/analytics/events') || req.url().includes('clarity.ms')) unauthAnalytics.push(req.url())
    })
    try {
      await unauthPage.goto(`${BASE_URL}/admin/seo/dashboard`, { waitUntil: 'networkidle' })
      assert.ok(unauthPage.url().includes('/admin/login'), `Expected redirect to /admin/login, got ${unauthPage.url()}`)
      await unauthPage.evaluate('window.scrollTo(0, 200)')
      await unauthPage.waitForTimeout(300)
      assert.deepEqual(unauthAnalytics, [], `Admin login must emit 0 analytics/clarity requests, got ${unauthAnalytics.join(', ')}`)
    } finally {
      await unauthContext.close()
    }

    // 2. Authenticated dashboard across 3 viewports x 2 themes (light & dark), isolated context per combination
    const hostname = new URL(BASE_URL).hostname
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]
    const themes = ['light', 'dark'] as const

    for (const theme of themes) {
      for (const viewport of viewports) {
        const authContext = await browser.newContext({ viewport })
        await authContext.addCookies([
          {
            name: 'sonic_admin_session',
            value: mintAdminCookie('admin'),
            domain: hostname,
            path: '/',
            httpOnly: true,
            sameSite: 'Lax',
          },
        ])
        const page = await authContext.newPage()
        await page.addInitScript(`try { localStorage.setItem('sonic_theme_mode_v2', '${theme}'); } catch {}`)
        const runtimeErrors: string[] = []
        const adminRequests: string[] = []
        page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
        page.on('console', (msg) => {
          if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
        })
        page.on('request', (req) => {
          if (req.url().includes('/api/analytics/events') || req.url().includes('clarity.ms')) adminRequests.push(req.url())
        })

        try {
          const res = await page.goto(`${BASE_URL}/admin/seo/dashboard`, { waitUntil: 'load' })
          assert.ok(res && res.status() === 200, `Expected 200 on dashboard (${theme}/${viewport.width}px), got ${res?.status()}`)
          await page.waitForFunction(`document.documentElement.dataset.theme === '${theme}'`, null, { timeout: 5000 })
          await page.waitForTimeout(400)

          for (const testId of [
            'dashboard-scroll-funnel',
            'dashboard-traffic-sources',
            'dashboard-top-paths',
            'dashboard-top-articles',
            'dashboard-top-products',
          ]) {
            await page.locator(`[data-testid="${testId}"]`).waitFor({ state: 'visible' })
          }

          const audit = await page.evaluate(`(() => {
            const bodyText = document.body.textContent || '';
            const hasCoverage = bodyText.includes('Coverage gaps');
            const hasCannibalization = bodyText.includes('Cannibalization');
            const vw = window.innerWidth;
            const docOverflow = document.documentElement.scrollWidth > vw + 1;
            const bodyOverflow = document.body.scrollWidth > vw + 1;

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
            for (const el of document.querySelectorAll('main *')) {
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
            const nodes = document.querySelectorAll('main h1, main h2, main p, main span, main a, main th, main td');
            for (const el of nodes) {
              const text = (el.textContent || '').trim();
              if (!text || el.children.length > 0) continue;
              const rect = el.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) continue;
              const style = getComputedStyle(el);
              const r = ratio(toRgb(style.color), effBg(el));
              if (r < 4.5) {
                contrastFailures.push({ text: text.slice(0, 40), ratio: Number(r.toFixed(2)), color: style.color });
                if (contrastFailures.length >= 10) break;
              }
            }

            return {
              theme: document.documentElement.dataset.theme,
              hasCoverage,
              hasCannibalization,
              docOverflow,
              bodyOverflow,
              docScrollWidth: document.documentElement.scrollWidth,
              vw,
              overflowingEls,
              contrastFailures,
            };
          })()`) as {
            theme: string
            hasCoverage: boolean
            hasCannibalization: boolean
            docOverflow: boolean
            bodyOverflow: boolean
            docScrollWidth: number
            vw: number
            overflowingEls: Array<Record<string, unknown>>
            contrastFailures: Array<{ text: string; ratio: number; color: string }>
          }

          assert.equal(audit.theme, theme, `Expected theme=${theme}, got ${audit.theme}`)
          assert.equal(audit.hasCoverage, true, 'Missing Coverage gaps section')
          assert.equal(audit.hasCannibalization, true, 'Missing Cannibalization section')
          assert.equal(audit.docOverflow, false, `Dashboard doc overflow (${theme}/${viewport.width}px): ${audit.docScrollWidth} > ${audit.vw}`)
          assert.equal(audit.bodyOverflow, false, `Dashboard body overflow (${theme}/${viewport.width}px)`)
          assert.deepEqual(audit.overflowingEls, [], `Dashboard overflowing elements (${theme}/${viewport.width}px): ${JSON.stringify(audit.overflowingEls)}`)
          assert.deepEqual(audit.contrastFailures, [], `Dashboard contrast failures (${theme}/${viewport.width}px): ${JSON.stringify(audit.contrastFailures)}`)
          assert.deepEqual(adminRequests, [], `Admin dashboard must emit 0 analytics/clarity requests, got ${adminRequests.join(', ')}`)
          assert.deepEqual(runtimeErrors, [], `Runtime errors (${theme}/${viewport.width}px): ${runtimeErrors.join('; ')}`)
        } finally {
          await authContext.close()
        }
      }
    }
  })
})
