import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type Page } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3195'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

async function checkDuplicateLinks(page: Page) {
  return page.evaluate(`(() => {
    const byName = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const style = getComputedStyle(a);
      const rect = a.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) continue;
      const aria = (a.getAttribute('aria-label') || '').trim();
      const imgAlt = (a.querySelector('img')?.getAttribute('alt') || '').trim();
      const accName = (aria || (a.textContent || '').trim() || imgAlt).replace(/\\s+/g, ' ').trim().toLowerCase();
      if (!accName) continue;
      const href = a.getAttribute('href') || '';
      if (!byName.has(accName)) byName.set(accName, new Set());
      byName.get(accName).add(href);
    }
    return Array.from(byName.entries())
      .filter(function (entry) { return entry[1].size > 1; })
      .map(function (entry) { return { name: entry[0], hrefs: Array.from(entry[1]) }; });
  })()`) as Promise<Array<{ name: string; hrefs: string[] }>>
}

async function measureButtonContrast(page: Page, selector: string) {
  return page.evaluate(`(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    function toRgb(color) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    }
    function lum(rgb) {
      const ch = rgb.map(function (v) {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    }
    return Array.from(document.querySelectorAll(${JSON.stringify(selector)})).map(function (el) {
      const s = getComputedStyle(el);
      const bg = s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? s.backgroundColor : 'rgb(255,255,255)';
      const l1 = lum(toRgb(s.color));
      const l2 = lum(toRgb(bg));
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return { text: (el.textContent || '').trim().slice(0, 40), ratio: Number(ratio.toFixed(2)) };
    });
  })()`) as Promise<Array<{ text: string; ratio: number }>>
}

async function attachAnalyticsCapture(page: Page) {
  const captured: Array<{ status: number; type: string; productId?: string }> = []
  await page.route('**/api/analytics/events', async (route) => {
    const req = route.request()
    if (req.method() !== 'POST') {
      await route.continue()
      return
    }
    const raw = req.postData() || req.postDataBuffer()?.toString('utf8') || '{}'
    let parsed: { type?: string; productId?: string } = {}
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = {}
    }
    const response = await route.fetch()
    captured.push({ status: response.status(), type: parsed.type || '', productId: parsed.productId })
    await route.fulfill({ response })
  })
  return captured
}

test('Conversion, Zalo quote consistency, and ARF brand focus E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-CBF-1: homepage hero Zalo quote, interactive ARF calculator & analytics 202', async () => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const context = await browser.newContext({ viewport: vp })
      const page = await context.newPage()
      const events = await attachAnalyticsCapture(page)
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))

      try {
        await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
        const heroRow = page.locator('[data-testid="hero-quote-row"]')
        assert.match(await heroRow.innerText(), /Báo giá trọn gói qua Zalo/)
        const heroText = await page.locator('div.lg\\:col-span-5').first().innerText()
        assert.ok(!heroText.includes('28.900.000'), 'Hero card still has 28.900.000')
        assert.ok(!heroText.includes('TĐ-01'), 'Hero card still has TĐ-01')

        // Interact with calculator
        await page.selectOption('#calculator-room', 'large')
        await page.selectOption('#calculator-budget', 'vip')
        await page.selectOption('#calculator-genre', 'remix')
        await page.waitForTimeout(100)

        const calcBox = page.locator('#du-toan-dan-karaoke')
        const calcText = await calcBox.innerText()
        assert.match(calcText, /ARF/)
        assert.match(calcText, /35m²/)
        assert.doesNotMatch(calcText, /\d{1,3}\.\d{3}\.\d{3}\s*đ/i)

        const calcZalo = calcBox.locator('a[data-analytics-event="zalo_click"]')
        const calcHref = (await calcZalo.getAttribute('href')) || ''
        const decoded = decodeURIComponent(calcHref)
        assert.ok(decoded.includes('>35m²'), `Expected >35m² in Zalo text: ${decoded}`)
        assert.ok(decoded.includes('Remix'), `Expected Remix in Zalo text: ${decoded}`)

        // Prevent external navigation & click calculator Zalo CTA
        await page.evaluate(() => {
          document.addEventListener('click', (e) => {
            const a = (e.target as HTMLElement)?.closest('#du-toan-dan-karaoke a')
            if (a) e.preventDefault()
          }, true)
        })
        await calcZalo.click()
        await page.waitForTimeout(500)
        assert.ok(events.some((e) => e.status === 202 && e.type === 'zalo_click'), `Missing calc zalo_click 202: ${JSON.stringify(events)}`)

        assert.deepEqual(await checkDuplicateLinks(page), [])
        assert.deepEqual(errors, [])
      } finally {
        await context.close()
      }
    }
  })

  await t.test('TC-E2E-CBF-2: /brands links only ARF and keeps Bose/JBL/Pioneer/Sony unlinked', async () => {
    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const context = await browser.newContext({ viewport: vp })
      const page = await context.newPage()
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))

      try {
        await page.goto(`${BASE_URL}/brands`, { waitUntil: 'networkidle' })
        const arfCount = await page.locator('a[href="/thuong-hieu/arf"]').count()
        assert.ok(arfCount >= 1, 'Expected link to /thuong-hieu/arf')

        const emptyLinks = await page.locator(
          'a[href*="/thuong-hieu/bose"], a[href*="/thuong-hieu/jbl"], a[href*="/thuong-hieu/pioneer"], a[href*="/thuong-hieu/sony"]',
        ).count()
        assert.equal(emptyLinks, 0, 'Must not link to empty brand routes')

        const noteText = await page.locator('[data-testid="non-stocked-brands-note"]').innerText()
        for (const name of ['Bose', 'JBL', 'Pioneer', 'Sony']) {
          assert.ok(noteText.includes(name), `Missing ${name} in non-stocked-brands-note`)
        }
        assert.equal(await page.locator('[data-testid="non-stocked-brands-note"] a[data-analytics-event="zalo_click"]').count(), 1)

        const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
        assert.ok(scrollW <= vp.width, `/brands overflow @ ${vp.width}: ${scrollW}`)
        assert.deepEqual(await checkDuplicateLinks(page), [])
        assert.deepEqual(errors, [])
      } finally {
        await context.close()
      }
    }
  })

  await t.test('TC-E2E-CBF-3: /combos/[slug] & /san-pham/[slug] keep Zalo quote & fire product analytics 202', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    const events = await attachAnalyticsCapture(page)

    try {
      await page.goto(`${BASE_URL}/combos/combo-karaoke-gia-dinh-premium`, { waitUntil: 'networkidle' })
      const comboBody = await page.locator('main').innerText()
      assert.match(comboBody, /Báo giá trọn gói qua Zalo/)
      assert.ok(!comboBody.includes('12.000.000'), 'Combo detail must not show hardcoded 12.000.000')
      assert.deepEqual(await checkDuplicateLinks(page), [])

      await page.goto(`${BASE_URL}/san-pham/arf-x12pro`, { waitUntil: 'networkidle' })
      const prodBody = await page.locator('main').innerText()
      assert.match(prodBody, /Báo giá tốt qua Zalo/)
      assert.ok(!prodBody.includes('20.000.000'), 'Product detail must not show hardcoded 20.000.000')
      assert.deepEqual(await checkDuplicateLinks(page), [])

      await page.evaluate(() => {
        document.addEventListener('click', (e) => {
          const a = (e.target as HTMLElement)?.closest('main a[data-product-id="arf-x12pro"]')
          if (a) e.preventDefault()
        }, true)
      })
      await page.locator('main a[data-analytics-event="zalo_click"][data-product-id="arf-x12pro"]').first().click()
      await page.locator('main a[data-analytics-event="phone_click"][data-product-id="arf-x12pro"]').first().click()
      await page.waitForTimeout(600)

      assert.ok(events.some((e) => e.status === 202 && e.type === 'zalo_click' && e.productId === 'arf-x12pro'), `Missing product zalo_click 202: ${JSON.stringify(events)}`)
      assert.ok(events.some((e) => e.status === 202 && e.type === 'phone_click' && e.productId === 'arf-x12pro'), `Missing product phone_click 202: ${JSON.stringify(events)}`)
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-CBF-4: /loa-quang-ngai room-guide CTA, computed contrast >= 4.5:1 & mobile overflow', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    const events = await attachAnalyticsCapture(page)

    try {
      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        await page.setViewportSize(vp)
        await page.goto(`${BASE_URL}/loa-quang-ngai`, { waitUntil: 'networkidle' })
        const cta = page.locator('[data-testid="room-guide-zalo-cta"] a[data-analytics-event="zalo_click"]')
        assert.equal(await cta.isVisible(), true)
        assert.match((await cta.getAttribute('href')) || '', /\?text=/)
        const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
        assert.ok(scrollW <= vp.width, `/loa-quang-ngai overflow @ ${vp.width}: ${scrollW}`)
        assert.deepEqual(await checkDuplicateLinks(page), [])
      }

      // Click room-guide CTA at 390x844
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => {
        document.addEventListener('click', (e) => {
          const a = (e.target as HTMLElement)?.closest('[data-testid="room-guide-zalo-cta"] a')
          if (a) e.preventDefault()
        }, true)
      })
      await page.locator('[data-testid="room-guide-zalo-cta"] a').click()
      await page.waitForTimeout(500)
      assert.ok(events.some((e) => e.status === 202 && e.type === 'zalo_click'), `Missing room-guide zalo_click 202: ${JSON.stringify(events)}`)

      // Contrast check across updated pages
      for (const route of ['/', '/loa-quang-ngai', '/brands', '/san-pham/arf-x12pro', '/combos/combo-karaoke-gia-dinh-premium']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(150)
        const rows = await measureButtonContrast(page, 'main a.bg-\\[\\#0052cc\\], main a.bg-\\[\\#b71c1c\\]')
        for (const row of rows) {
          assert.ok(row.ratio >= 4.5, `Contrast fail on ${route}: ${JSON.stringify(row)}`)
        }
      }
    } finally {
      await context.close()
    }
  })
})
