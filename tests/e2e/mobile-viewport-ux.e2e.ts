import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type Page } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3193'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ARTICLE_PATH = '/kien-thuc/cach-chon-loa-phu-hop-cho-khong-gian-nghe-nhac-tai-gia'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

async function measureBarContrast(page: Page) {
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
    const items = Array.from(document.querySelectorAll('[data-testid="mobile-bottom-bar"] a, [data-testid="mobile-bottom-bar"] button'));
    return items.map(function (el) {
      const s = getComputedStyle(el);
      const bg = s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? s.backgroundColor : 'rgb(255,255,255)';
      const l1 = lum(toRgb(s.color));
      const l2 = lum(toRgb(bg));
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return { text: (el.textContent || '').trim(), ratio: Number(ratio.toFixed(2)) };
    });
  })()`) as Promise<Array<{ text: string; ratio: number }>>
}

test('Mobile viewport & bottom action bar E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-MVU-1: sticky header <= 68px, subtitle intact on 375/390, and mutually exclusive search/menu toggles', async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    try {
      for (const route of ['/', '/loa-quang-ngai', ARTICLE_PATH]) {
        for (const vp of [
          { width: 320, height: 568 },
          { width: 375, height: 667 },
          { width: 390, height: 844 },
        ]) {
          await page.setViewportSize(vp)
          const res = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' })
          assert.equal(res?.status(), 200, `${route} expected 200`)
          await page.waitForTimeout(150)

          const metrics = await page.evaluate(() => {
            const header = document.querySelector('header')!
            const rect = header.getBoundingClientRect()
            window.scrollTo(0, 600)
            const stickyTop = Math.round(header.getBoundingClientRect().top)
            window.scrollTo(0, 0)
            const subtitle = Array.from(header.querySelectorAll('span')).find((el) =>
              el.textContent?.includes('Âm Thanh & Dàn Karaoke'),
            )
            return {
              headerHeight: Math.round(rect.height),
              stickyTop,
              docScrollW: document.documentElement.scrollWidth,
              vw: window.innerWidth,
              subtitleTruncated: subtitle ? subtitle.scrollWidth > subtitle.clientWidth + 1 : null,
            }
          })

          assert.ok(metrics.headerHeight <= 68, `${route} @ ${vp.width}px headerHeight=${metrics.headerHeight} > 68`)
          assert.ok(Math.abs(metrics.stickyTop) <= 1, `${route} @ ${vp.width}px stickyTop=${metrics.stickyTop}`)
          assert.ok(metrics.docScrollW <= vp.width, `${route} @ ${vp.width}px docScrollW=${metrics.docScrollW}`)
          if (vp.width >= 375) {
            assert.equal(metrics.subtitleTruncated, false, `${route} @ ${vp.width}px subtitle should not truncate`)
          }
        }
      }

      // Search & menu toggle interaction on 390x844
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(150)
      assert.equal(await page.locator('input[aria-label="Tìm kiếm sản phẩm trên di động"]').count(), 0)

      await page.click('button[aria-label="Mở tìm kiếm"]')
      const searchInput = page.locator('input[aria-label="Tìm kiếm sản phẩm trên di động"]')
      await searchInput.waitFor({ state: 'visible' })
      const searchState = await page.evaluate(() => {
        const input = document.querySelector('input[aria-label="Tìm kiếm sản phẩm trên di động"]')!
        return {
          expanded: document.querySelector('button[aria-label="Đóng tìm kiếm"]')?.getAttribute('aria-expanded'),
          focused: document.activeElement === input,
          fontSize: parseFloat(getComputedStyle(input).fontSize),
          docScrollW: document.documentElement.scrollWidth,
        }
      })
      assert.equal(searchState.expanded, 'true')
      assert.equal(searchState.focused, true)
      assert.ok(searchState.fontSize >= 16, `iOS auto-zoom guard failed: fontSize=${searchState.fontSize}`)
      assert.ok(searchState.docScrollW <= 390)

      await page.click('button[aria-label="Mở menu"]')
      await page.waitForTimeout(100)
      assert.equal(await page.locator('input[aria-label="Tìm kiếm sản phẩm trên di động"]').count(), 0)
      assert.equal(await page.locator('header:has-text("264 Phan Đình Phùng")').count() >= 1, true)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(100)
      const closedHeight = await page.evaluate(() => Math.round(document.querySelector('header')!.getBoundingClientRect().height))
      assert.ok(closedHeight <= 68, `Expected closed header <= 68, got ${closedHeight}`)
      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-MVU-2: bottom bar 2-col vs 3-col, single session fetch, AI sheet, 503 fallback & analytics 202', async () => {
    // Case A: disabled
    const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageA = await ctxA.newPage()
    let fetchCountA = 0
    await pageA.route('**/api/assistant/session', async (route) => {
      fetchCountA += 1
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { enabled: false } }) })
    })
    try {
      await pageA.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      assert.equal(fetchCountA, 1, `Expected 1 /api/assistant/session fetch, got ${fetchCountA}`)
      const barA = await pageA.evaluate(() => {
        const bar = document.querySelector('[data-testid="mobile-bottom-bar"]')!
        const r = bar.getBoundingClientRect()
        const actions = Array.from(bar.querySelectorAll('a, button')).map((el) => ({
          text: (el.textContent || '').trim(),
          height: Math.round(el.getBoundingClientRect().height),
        }))
        const floatingVisible = Boolean(document.querySelector('button[aria-label="Mở liên hệ nhanh"]')?.getBoundingClientRect().width)
        const leftAssistantVisible = Boolean(document.querySelector('button[aria-label="Mở trợ lý tư vấn"]')?.getBoundingClientRect().width)
        return { height: Math.round(r.height), actions, floatingVisible, leftAssistantVisible }
      })
      assert.ok(barA.height >= 48 && barA.height <= 64, `Bottom bar height=${barA.height}`)
      assert.equal(barA.actions.length, 2)
      assert.deepEqual(barA.actions.map((a) => a.text), ['Gọi', 'Zalo'])
      for (const a of barA.actions) assert.ok(a.height >= 44)
      assert.equal(barA.floatingVisible, false)
      assert.equal(barA.leftAssistantVisible, false)
      for (const row of await measureBarContrast(pageA)) {
        assert.ok(row.ratio >= 4.5, `Bottom bar contrast fail: ${JSON.stringify(row)}`)
      }
    } finally {
      await ctxA.close()
    }

    // Case B: enabled -> 3 cols, still 1 fetch, AI sheet fits cleanly above bar
    const ctxB = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const pageB = await ctxB.newPage()
    let fetchCountB = 0
    await pageB.route('**/api/assistant/session', async (route) => {
      fetchCountB += 1
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { enabled: true } }) })
    })
    try {
      await pageB.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      assert.equal(fetchCountB, 1, `Expected 1 /api/assistant/session fetch when enabled, got ${fetchCountB}`)
      const barB = await pageB.evaluate(() => {
        const items = Array.from(document.querySelectorAll('[data-testid="mobile-bottom-bar"] a, [data-testid="mobile-bottom-bar"] button'))
        return items.map((el) => ({
          text: (el.textContent || '').trim(),
          width: el.getBoundingClientRect().width,
        }))
      })
      assert.deepEqual(barB.map((item) => item.text), ['Gọi', 'Zalo', 'Hỏi AI'])
      const widths = barB.map((item) => item.width)
      assert.ok(Math.max(...widths) - Math.min(...widths) <= 2, `Expected equal 3 columns, got widths=${JSON.stringify(widths)}`)

      const aiBtn = pageB.locator('[data-testid="mobile-bottom-bar"] button:has-text("Hỏi AI")')
      await aiBtn.waitFor({ state: 'visible' })
      assert.equal(await pageB.locator('button[aria-label="Mở trợ lý tư vấn"]').isVisible(), false)

      await aiBtn.click()
      const dialog = pageB.locator('section[role="dialog"][aria-label="Trợ lý tư vấn Tiến Đạt Audio"]')
      await dialog.waitFor({ state: 'visible' })
      for (const row of await measureBarContrast(pageB)) {
        assert.ok(row.ratio >= 4.5, `Active bottom bar contrast fail: ${JSON.stringify(row)}`)
      }
      const geom = await pageB.evaluate(() => {
        const d = document.querySelector('section[role="dialog"][aria-label="Trợ lý tư vấn Tiến Đạt Audio"]')!.getBoundingClientRect()
        const bar = document.querySelector('[data-testid="mobile-bottom-bar"]')!.getBoundingClientRect()
        const header = document.querySelector('header')!.getBoundingClientRect()
        return {
          dTop: d.top,
          dBottom: d.bottom,
          dLeft: d.left,
          dRight: d.right,
          barTop: bar.top,
          headerBottom: header.bottom,
          vw: window.innerWidth,
        }
      })
      assert.ok(geom.dBottom <= geom.barTop + 2, `Dialog overlaps bottom bar: ${JSON.stringify(geom)}`)
      assert.ok(geom.dTop >= geom.headerBottom - 1, `Dialog overlaps header: ${JSON.stringify(geom)}`)
      assert.ok(geom.dLeft >= 0 && geom.dRight <= geom.vw + 1, `Dialog horizontal overflow: ${JSON.stringify(geom)}`)
      assert.equal(await aiBtn.getAttribute('aria-expanded'), 'true')

      // Close via real touch/click button on dialog header
      await pageB.click('button[aria-label="Đóng trợ lý"]')
      await pageB.waitForTimeout(100)
      assert.equal(await dialog.count(), 0)
      assert.equal(await aiBtn.getAttribute('aria-expanded'), 'false')
      assert.equal(await pageB.locator('button[aria-label="Mở trợ lý tư vấn"]').isVisible(), false)

      // Re-open and close via Escape
      await aiBtn.click()
      await dialog.waitFor({ state: 'visible' })
      await pageB.keyboard.press('Escape')
      await pageB.waitForTimeout(100)
      assert.equal(await dialog.count(), 0)
      assert.equal(await aiBtn.getAttribute('aria-expanded'), 'false')
      assert.equal(await pageB.locator('button[aria-label="Mở trợ lý tư vấn"]').isVisible(), false)
    } finally {
      await ctxB.close()
    }

    // Case C: 503 fallback to 2 cols without pageerror
    const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageC = await ctxC.newPage()
    const errorsC: string[] = []
    pageC.on('pageerror', (err) => errorsC.push(err.message))
    await pageC.route('**/api/assistant/session', async (route) => {
      await route.fulfill({ status: 503, body: 'unavailable' })
    })
    try {
      await pageC.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      assert.equal(await pageC.locator('[data-testid="mobile-bottom-bar"] a, [data-testid="mobile-bottom-bar"] button').count(), 2)
      assert.deepEqual(errorsC, [])
    } finally {
      await ctxC.close()
    }

    // Case D: analytics 202 side-effect on mobile bottom bar clicks
    const ctxD = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const pageD = await ctxD.newPage()
    const analyticsEvents: Array<{ status: number; type: string }> = []
    await pageD.route('**/api/analytics/events', async (route) => {
      const req = route.request()
      if (req.method() !== 'POST') {
        await route.continue()
        return
      }
      const raw = req.postData() || req.postDataBuffer()?.toString('utf8') || '{}'
      let type = ''
      try {
        type = (JSON.parse(raw) as { type?: string }).type || ''
      } catch {
        type = ''
      }
      const response = await route.fetch()
      analyticsEvents.push({ status: response.status(), type })
      await route.fulfill({ response })
    })
    try {
      await pageD.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      await pageD.evaluate(() => {
        document.addEventListener('click', (e) => {
          const a = (e.target as HTMLElement)?.closest('[data-testid="mobile-bottom-bar"] a')
          if (a) e.preventDefault()
        }, true)
      })
      await pageD.click('[data-testid="mobile-bottom-bar"] a[data-analytics-event="phone_click"]')
      await pageD.click('[data-testid="mobile-bottom-bar"] a[data-analytics-event="zalo_click"]')
      await pageD.waitForTimeout(800)
      assert.ok(analyticsEvents.some((e) => e.status === 202 && e.type === 'phone_click'), `Missing phone_click 202: ${JSON.stringify(analyticsEvents)}`)
      assert.ok(analyticsEvents.some((e) => e.status === 202 && e.type === 'zalo_click'), `Missing zalo_click 202: ${JSON.stringify(analyticsEvents)}`)
    } finally {
      await ctxD.close()
    }
  })

  await t.test('TC-E2E-MVU-3: /loa-quang-ngai stacked cards, top padding, unobstructed article CTAs, footer clearance & desktop parity', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await page.route('**/api/assistant/session', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { enabled: true } }) })
    })

    try {
      // /loa-quang-ngai mobile cards vs desktop table
      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp)
        await page.goto(`${BASE_URL}/loa-quang-ngai`, { waitUntil: 'networkidle' })
        const roomState = await page.evaluate(() => {
          const cards = document.querySelector('[data-testid="room-guide-cards"]') as HTMLElement | null
          const table = document.querySelector('[data-testid="room-guide-table"]') as HTMLElement | null
          const cardItems = cards ? Array.from(cards.children) : []
          return {
            cardsVisible: Boolean(cards && cards.getBoundingClientRect().height > 0),
            cardCount: cardItems.length,
            cardsOverflow: cardItems.some((el) => el.scrollWidth > el.clientWidth + 1),
            tableVisible: Boolean(table && table.getBoundingClientRect().height > 0),
          }
        })
        assert.equal(roomState.cardsVisible, true)
        assert.equal(roomState.cardCount, 3)
        assert.equal(roomState.cardsOverflow, false)
        assert.equal(roomState.tableVisible, false)
      }

      // Top padding clearance <= 44px across key routes at 390x844
      await page.setViewportSize({ width: 390, height: 844 })
      for (const route of ['/loa-quang-ngai', '/products', '/combos', '/kien-thuc', '/contact', ARTICLE_PATH]) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(150)
        const gap = await page.evaluate(() => {
          const header = document.querySelector('header')!.getBoundingClientRect()
          const target = document.querySelector('main nav[aria-label="Breadcrumb"], main article')
          const rect = target?.getBoundingClientRect()
          return rect ? Math.round(rect.top - header.bottom) : null
        })
        assert.ok(gap !== null && gap >= 0 && gap <= 44, `${route} top gap=${gap}px (expected 0..44)`)
      }

      // Unobstructed Quick Summary CTAs on article at 320 & 390 with assistant enabled
      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp)
        await page.goto(`${BASE_URL}${ARTICLE_PATH}`, { waitUntil: 'networkidle' })
        await page.locator('[data-testid="article-quick-summary"]').scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        const ctaReport = await page.evaluate(() => {
          const ctas = Array.from(document.querySelectorAll('[data-testid="article-quick-summary"] a[data-analytics-event]'))
          return ctas.map((el) => {
            el.scrollIntoView({ block: 'center', behavior: 'instant' })
            const r = el.getBoundingClientRect()
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            return {
              text: (el.textContent || '').trim(),
              height: Math.round(r.height),
              hitSelf: Boolean(hit && (el === hit || el.contains(hit))),
              hitTag: hit ? `${hit.tagName}.${String(hit.className || '').slice(0, 40)}` : 'null',
            }
          })
        })
        assert.ok(ctaReport.length >= 4)
        for (const row of ctaReport) {
          assert.ok(row.height >= 44, `CTA height < 44: ${JSON.stringify(row)}`)
          assert.equal(row.hitSelf, true, `CTA blocked @ ${vp.width}: ${JSON.stringify(row)}`)
        }

        // Zero identical-links-same-purpose violations on mobile while MobileBottomBar is visible
        const duplicateLinks = await page.evaluate(() => {
          const byName = new Map<string, Set<string>>()
          for (const a of document.querySelectorAll('a[href]')) {
            const style = getComputedStyle(a)
            const rect = a.getBoundingClientRect()
            if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
              continue
            }
            const aria = (a.getAttribute('aria-label') || '').trim()
            const imgAlt = (a.querySelector('img')?.getAttribute('alt') || '').trim()
            const accName = (aria || (a.textContent || '').trim() || imgAlt).replace(/\s+/g, ' ').trim().toLowerCase()
            if (!accName) continue
            const href = a.getAttribute('href') || ''
            if (!byName.has(accName)) byName.set(accName, new Set())
            byName.get(accName)!.add(href)
          }
          return Array.from(byName.entries())
            .filter(([, hrefs]) => hrefs.size > 1)
            .map(([name, hrefs]) => ({ name, hrefs: Array.from(hrefs) }))
        })
        assert.deepEqual(duplicateLinks, [], `Mobile identical-links-same-purpose @ ${vp.width}: ${JSON.stringify(duplicateLinks)}`)
      }

      // Footer clearance at bottom of / and /loa-quang-ngai
      await page.setViewportSize({ width: 390, height: 844 })
      for (const route of ['/', '/loa-quang-ngai']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' })
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await page.waitForTimeout(150)
        const footerReport = await page.evaluate(() => {
          const barTop = document.querySelector('[data-testid="mobile-bottom-bar"]')!.getBoundingClientRect().top
          return ['Chính sách bảo hành', 'Hỗ trợ kỹ thuật'].map((label) => {
            const el = Array.from(document.querySelectorAll('footer a')).find((a) => (a.textContent || '').trim() === label)
            const r = el?.getBoundingClientRect()
            const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
            return {
              label,
              bottom: r ? Math.round(r.bottom) : null,
              barTop: Math.round(barTop),
              hitSelf: Boolean(hit && el && (el === hit || el.contains(hit))),
            }
          })
        })
        for (const row of footerReport) {
          assert.ok(row.bottom !== null && row.bottom <= row.barTop + 1, `Footer link covered on ${route}: ${JSON.stringify(row)}`)
          assert.equal(row.hitSelf, true, `Footer link hit-test failed on ${route}: ${JSON.stringify(row)}`)
        }
      }

      // Desktop 1280x800 parity
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.goto(`${BASE_URL}/loa-quang-ngai`, { waitUntil: 'networkidle' })
      const desktop = await page.evaluate(() => ({
        bottomBarVisible: Boolean(document.querySelector('[data-testid="mobile-bottom-bar"]')?.getBoundingClientRect().height),
        floatingVisible: Boolean(document.querySelector('button[aria-label="Mở liên hệ nhanh"]')?.getBoundingClientRect().width),
        assistantVisible: Boolean(document.querySelector('button[aria-label="Mở trợ lý tư vấn"]')?.getBoundingClientRect().width),
        tableVisible: Boolean(document.querySelector('[data-testid="room-guide-table"]')?.getBoundingClientRect().height),
        cardsVisible: Boolean(document.querySelector('[data-testid="room-guide-cards"]')?.getBoundingClientRect().height),
      }))
      assert.equal(desktop.bottomBarVisible, false)
      assert.equal(desktop.floatingVisible, true)
      assert.equal(desktop.assistantVisible, true)
      assert.equal(desktop.tableVisible, true)
      assert.equal(desktop.cardsVisible, false)
    } finally {
      await context.close()
    }
  })
})
