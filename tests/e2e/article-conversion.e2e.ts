import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3197'
const ARTICLE_PATH = '/kien-thuc/cach-chon-loa-phu-hop-cho-khong-gian-nghe-nhac-tai-gia'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

test('Article GEO/AIO conversion, contrast, overflow, and analytics proxy E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-1: renders Quick Summary, 3 backfilled related products, zero raw LaTeX, and zero overflow across 320/390/1280px', async () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]

    for (const viewport of viewports) {
      const context = await browser.newContext({ viewport })
      const page = await context.newPage()
      const runtimeErrors: string[] = []
      page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
      page.on('console', (msg) => {
        if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
      })

      try {
        const res = await page.goto(`${BASE_URL}${ARTICLE_PATH}`, { waitUntil: 'networkidle' })
        assert.ok(res && res.status() === 200, `Expected 200 on ${ARTICLE_PATH}, got ${res?.status()}`)

        await page.locator('[data-testid="article-quick-summary"]').waitFor({ state: 'visible' })
        await page.locator('[data-testid="article-bottom-cta"]').waitFor({ state: 'visible' })

        const audit = await page.evaluate(`(() => {
          const article = document.querySelector('article');
          const text = article ? article.innerText : '';
          const rawLatexHits = text.match(/\\\\text\\{|\\\\mathbf|\\\\frac\\{|\\\\rightarrow|\\\\Omega|\\$\\$/g) || [];
          const relatedSection = Array.from(document.querySelectorAll('section')).find((sec) =>
            (sec.textContent || '').includes('Thiết bị liên quan')
          );
          const relatedCards = relatedSection ? relatedSection.querySelectorAll('article.group').length : 0;

          const vw = window.innerWidth;
          const docOverflow = document.documentElement.scrollWidth > vw + 1;
          const bodyOverflow = document.body.scrollWidth > vw + 1;

          function isClippedByScrollParent(el) {
            let cur = el.parentElement;
            while (cur && cur !== document.body && cur !== document.documentElement) {
              const style = getComputedStyle(cur);
              if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
                const rect = cur.getBoundingClientRect();
                if (rect.right <= vw + 1) return true;
              }
              cur = cur.parentElement;
            }
            return false;
          }

          const overflowingEls = [];
          for (const el of document.querySelectorAll('*')) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.right > vw + 1 && !isClippedByScrollParent(el)) {
              overflowingEls.push({
                tag: el.tagName,
                className: String(el.className || '').slice(0, 80),
                right: Math.round(rect.right),
                vw,
              });
              if (overflowingEls.length >= 5) break;
            }
          }

          return {
            rawLatexHits,
            relatedCards,
            docOverflow,
            bodyOverflow,
            docScrollWidth: document.documentElement.scrollWidth,
            bodyScrollWidth: document.body.scrollWidth,
            vw,
            overflowingEls,
          };
        })()`) as {
          rawLatexHits: string[]
          relatedCards: number
          docOverflow: boolean
          bodyOverflow: boolean
          docScrollWidth: number
          bodyScrollWidth: number
          vw: number
          overflowingEls: Array<Record<string, unknown>>
        }

        assert.deepEqual(audit.rawLatexHits, [], `Found raw LaTeX in article text at ${viewport.width}px`)
        assert.equal(audit.relatedCards, 3, `Expected 3 backfilled related product cards, got ${audit.relatedCards}`)
        assert.equal(audit.docOverflow, false, `doc overflow at ${viewport.width}px: ${audit.docScrollWidth} > ${audit.vw}`)
        assert.equal(audit.bodyOverflow, false, `body overflow at ${viewport.width}px: ${audit.bodyScrollWidth} > ${audit.vw}`)
        assert.deepEqual(audit.overflowingEls, [], `Overflowing elements at ${viewport.width}px: ${JSON.stringify(audit.overflowingEls)}`)
        assert.deepEqual(runtimeErrors, [], `Runtime errors at ${viewport.width}px: ${runtimeErrors.join('; ')}`)
      } finally {
        await context.close()
      }
    }
  })

  await t.test('TC-E2E-2: computed contrast >= 4.5:1 on article CTAs/labels and zero identical-links-same-purpose violations', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    try {
      await page.goto(`${BASE_URL}${ARTICLE_PATH}`, { waitUntil: 'networkidle' })
      const report = await page.evaluate(`(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');

        function toRgb(colorStr) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = '#000000';
          ctx.fillStyle = colorStr;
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

        function composite(fg, bg) {
          const a = fg[3];
          return [
            Math.round(fg[0] * a + bg[0] * (1 - a)),
            Math.round(fg[1] * a + bg[1] * (1 - a)),
            Math.round(fg[2] * a + bg[2] * (1 - a)),
            1,
          ];
        }

        function effectiveBg(el) {
          const layers = [];
          let cur = el;
          while (cur) {
            const bg = getComputedStyle(cur).backgroundColor;
            if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
              layers.unshift(toRgb(bg));
            }
            cur = cur.parentElement;
          }
          let result = [255, 255, 255, 1];
          for (const layer of layers) {
            result = composite(layer, result);
          }
          return result;
        }

        function ratio(fg, bg) {
          const l1 = lum(fg);
          const l2 = lum(bg);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }

        const targets = [
          ...document.querySelectorAll('[data-testid="article-quick-summary"] a, [data-testid="article-quick-summary"] p'),
          ...document.querySelectorAll('[data-testid="article-bottom-cta"] a, [data-testid="article-bottom-cta"] p, [data-testid="article-bottom-cta"] h3'),
        ];

        const contrastFailures = [];
        for (const el of targets) {
          const text = (el.textContent || '').trim();
          if (!text) continue;
          const style = getComputedStyle(el);
          const fg = toRgb(style.color);
          const bg = effectiveBg(el);
          const r = ratio(fg, bg);
          if (r < 4.5) {
            contrastFailures.push({ text: text.slice(0, 40), ratio: Number(r.toFixed(2)), color: style.color });
          }
        }

        const linkMap = new Map();
        for (const a of document.querySelectorAll('a[href]')) {
          const rect = a.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const name = (a.getAttribute('aria-label') || a.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
          if (!name) continue;
          const href = new URL(a.href, window.location.origin).href;
          if (!linkMap.has(name)) linkMap.set(name, new Set());
          linkMap.get(name).add(href);
        }

        const duplicateLinks = [];
        for (const [name, hrefs] of linkMap.entries()) {
          if (hrefs.size > 1) {
            duplicateLinks.push({ name, hrefs: Array.from(hrefs) });
          }
        }

        return { checkedCount: targets.length, contrastFailures, duplicateLinks };
      })()`) as {
        checkedCount: number
        contrastFailures: Array<{ text: string; ratio: number; color: string }>
        duplicateLinks: Array<{ name: string; hrefs: string[] }>
      }

      assert.ok(report.checkedCount >= 6, `Expected at least 6 checked CTA/label elements, got ${report.checkedCount}`)
      assert.deepEqual(report.contrastFailures, [], `WCAG AA contrast failures: ${JSON.stringify(report.contrastFailures)}`)
      assert.deepEqual(report.duplicateLinks, [], `Identical links with different hrefs: ${JSON.stringify(report.duplicateLinks)}`)
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-3: real CTA clicks dispatch POST /api/analytics/events -> 202 and reverse-proxy API guard works', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()

    const capturedEvents: Array<{ status: number; payload: Record<string, unknown> }> = []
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
      capturedEvents.push({ status: res.status(), payload })
      await route.fulfill({ response: res })
    })

    // Prevent external navigations/popups from breaking the test page while allowing real click events to bubble
    await page.addInitScript(() => {
      window.open = () => null
      document.addEventListener('click', (event) => {
        const anchor = (event.target as HTMLElement | null)?.closest('a')
        if (!anchor) return
        const href = anchor.getAttribute('href') || ''
        if (href.startsWith('https://zalo.me/') || href.startsWith('tel:')) {
          event.preventDefault()
        }
      })
    })

    try {
      await page.goto(`${BASE_URL}${ARTICLE_PATH}`, { waitUntil: 'networkidle' })

      // (a) Quick Summary Zalo CTA
      const quickZalo = page.locator('[data-testid="article-quick-summary"] a[data-analytics-event="zalo_click"]').first()
      await quickZalo.click()

      // (b) Related SonicProductCard Zalo CTA
      const relatedZalo = page.locator('article.group a[data-analytics-event="zalo_click"]').first()
      await relatedZalo.click()

      // (c) SonicHeader hotline link
      const headerPhone = page.locator('header a[data-analytics-event="phone_click"]').first()
      await headerPhone.click()

      // (d) Bottom CTA /contact?article=...
      const bottomContact = page.locator('[data-testid="article-bottom-cta"] a[href^="/contact?article="]').first()
      await Promise.all([
        page.waitForURL(/\/contact\?article=/),
        bottomContact.click(),
      ])

      // Wait briefly for sendBeacon responses
      await page.waitForTimeout(400)

      assert.ok(capturedEvents.length >= 4, `Expected >= 4 analytics POST events, captured ${capturedEvents.length}`)
      for (const evt of capturedEvents) {
        assert.equal(evt.status, 202, `Expected HTTP 202 for ${JSON.stringify(evt.payload)}, got ${evt.status}`)
        assert.ok(typeof evt.payload.sessionId === 'string' && evt.payload.sessionId.length > 0, 'Missing sessionId')
      }

      const hasArticleZalo = capturedEvents.some((e) => e.payload.type === 'zalo_click' && Boolean(e.payload.postId))
      const hasProductZalo = capturedEvents.some((e) => e.payload.type === 'zalo_click' && Boolean(e.payload.productId))
      const hasPhoneClick = capturedEvents.some((e) => e.payload.type === 'phone_click')
      const hasArticleCta = capturedEvents.some((e) => e.payload.type === 'article_cta' && Boolean(e.payload.postId))

      assert.ok(hasArticleZalo, `Missing article zalo_click with postId in ${JSON.stringify(capturedEvents)}`)
      assert.ok(hasProductZalo, `Missing product zalo_click with productId in ${JSON.stringify(capturedEvents)}`)
      assert.ok(hasPhoneClick, `Missing phone_click in ${JSON.stringify(capturedEvents)}`)
      assert.ok(hasArticleCta, `Missing article_cta with postId in ${JSON.stringify(capturedEvents)}`)
    } finally {
      await context.close()
    }

    // Reverse-proxy API probes directly against running Next.js server
    const validBody = JSON.stringify({
      type: 'zalo_click',
      sessionId: 'e2e-proxy-session',
      path: ARTICLE_PATH,
      postId: 'post-1',
    })

    const prodProxyRes = await fetch(`${BASE_URL}/api/analytics/events`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://tiendataudioquangngai.id.vn',
        'x-forwarded-host': 'tiendataudioquangngai.id.vn',
        'x-forwarded-proto': 'https',
      },
      body: validBody,
    })
    assert.equal(prodProxyRes.status, 202)
    assert.equal(((await prodProxyRes.json()) as { accepted: boolean }).accepted, true)

    const spoofedRes = await fetch(`${BASE_URL}/api/analytics/events`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        'x-forwarded-host': 'evil.example',
      },
      body: validBody,
    })
    assert.equal(spoofedRes.status, 403)
    assert.deepEqual(await spoofedRes.json(), { accepted: false })

    const malformedRes = await fetch(`${BASE_URL}/api/analytics/events`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'not-a-url',
      },
      body: validBody,
    })
    assert.equal(malformedRes.status, 403)
    assert.deepEqual(await malformedRes.json(), { accepted: false })
  })
})
