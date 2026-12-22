import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3198'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

test('Lighthouse performance & accessibility empirical browser suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC4: homepage loads zero framer-motion JS chunks and zero runtime errors', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    const jsResponses: Array<{ url: string; body: string }> = []

    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })
    page.on('response', async (res) => {
      const url = res.url()
      if (url.includes('/_next/static/chunks/') && url.endsWith('.js') && res.status() === 200) {
        try {
          jsResponses.push({ url, body: await res.text() })
        } catch {
          // ignore aborted response reads on close
        }
      }
    })

    try {
      const response = await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      assert.ok(response && response.status() < 400, `Unexpected status ${response?.status()}`)
      assert.ok(jsResponses.length >= 1, 'Expected at least 1 Next.js JS chunk')

      const motionChunks = jsResponses
        .filter((chunk) => /framer-motion|MotionGlobalConfig|AnimatePresence/.test(chunk.body))
        .map((chunk) => chunk.url)
      assert.deepEqual(motionChunks, [], `Unexpected framer-motion chunks on /: ${motionChunks.join(', ')}`)
      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })

  await t.test('TC5: computed color contrast >= 4.5:1 on header, product cards, and footer', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()

    async function measureContrast(selectors: Array<{ label: string; fgSelector: string; bgSelector?: string }>) {
      return page.evaluate(`(() => {
        const items = ${JSON.stringify(selectors)};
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

        function effectiveBg(el) {
          let cur = el;
          while (cur) {
            const bg = getComputedStyle(cur).backgroundColor;
            if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
              const rgba = toRgb(bg);
              if (rgba[3] > 0.9) return rgba;
            }
            cur = cur.parentElement;
          }
          return [255, 255, 255, 1];
        }

        const results = [];
        for (const item of items) {
          const nodes = Array.from(document.querySelectorAll(item.fgSelector));
          for (const node of nodes) {
            const style = getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden' || node.getBoundingClientRect().width === 0) {
              continue;
            }
            const fg = toRgb(style.color);
            const bgEl = item.bgSelector ? (node.closest(item.bgSelector) || document.querySelector(item.bgSelector) || node) : node;
            const bg = effectiveBg(bgEl);
            const l1 = lum(fg);
            const l2 = lum(bg);
            const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            results.push({ label: item.label, text: (node.textContent || '').trim().slice(0, 40), ratio: Number(ratio.toFixed(2)) });
          }
        }
        return results;
      })()`) as Promise<Array<{ label: string; text: string; ratio: number }>>
    }

    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(250)
      const homeContrasts = await measureContrast([
        { label: 'header-hotline', fgSelector: 'header a[href="tel:0934995657"] strong', bgSelector: 'a' },
        { label: 'product-badge', fgSelector: 'article.group > div.relative > div.absolute > span.rounded' },
        { label: 'footer-bottom-p', fgSelector: 'footer div.mt-12 p', bgSelector: 'footer' },
        { label: 'footer-bottom-span', fgSelector: 'footer div.mt-12 span', bgSelector: 'footer' },
        { label: 'footer-bottom-link', fgSelector: 'footer div.mt-12 a', bgSelector: 'footer' },
      ])
      assert.ok(homeContrasts.length >= 6, `Expected contrast nodes, got ${homeContrasts.length}`)
      for (const row of homeContrasts) {
        assert.ok(row.ratio >= 4.5, `Contrast fail on /: ${JSON.stringify(row)}`)
      }

      await page.goto(`${BASE_URL}/combos`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(200)
      const navContrast = await measureContrast([
        { label: 'header-active-nav', fgSelector: 'header nav a[href="/combos"]' },
      ])
      assert.equal(navContrast.length, 1)
      assert.ok(navContrast[0].ratio >= 4.5, `Contrast fail on /combos nav: ${JSON.stringify(navContrast[0])}`)
    } finally {
      await context.close()
    }
  })

  await t.test('TC6: identical-links-same-purpose and WCAG 2.5.3 Label-in-Name on / and /products', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()

    try {
      for (const route of ['/', '/products']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(250)
        const report = await page.evaluate(() => {
          const cards = document.querySelectorAll('article.group')
          const detailLinks = Array.from(document.querySelectorAll('article.group a')).filter(
            (a) => (a.textContent || '').trim() === 'Xem chi tiết',
          )
          const quoteLinks = Array.from(document.querySelectorAll('article.group a')).filter(
            (a) => (a.textContent || '').trim() === 'Nhận báo giá',
          )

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

          const duplicatesWithDifferentHref = Array.from(byName.entries())
            .filter(([, hrefs]) => hrefs.size > 1)
            .map(([name, hrefs]) => ({ name, hrefs: Array.from(hrefs) }))

          return {
            cardCount: cards.length,
            detailAriaLabels: detailLinks.map((a) => a.getAttribute('aria-label') || ''),
            quoteAriaLabels: quoteLinks.map((a) => a.getAttribute('aria-label') || ''),
            duplicatesWithDifferentHref,
          }
        })

        assert.ok(report.cardCount >= 2, `${route} expected >= 2 product cards, got ${report.cardCount}`)
        assert.ok(report.detailAriaLabels.length >= 2)
        assert.ok(report.quoteAriaLabels.length >= 2)
        for (const label of report.detailAriaLabels) {
          assert.match(label, /^Xem chi tiết \S+/)
        }
        for (const label of report.quoteAriaLabels) {
          assert.match(label, /^Nhận báo giá \S+.*qua Zalo$/)
        }
        assert.deepEqual(
          report.duplicatesWithDifferentHref,
          [],
          `${route} duplicate accessible names with different hrefs: ${JSON.stringify(report.duplicatesWithDifferentHref)}`,
        )
      }
    } finally {
      await context.close()
    }
  })

  await t.test('TC7: FloatingContact on desktop and MobileBottomBar on mobile (keyboard, reduced-motion, 320/390/1280)', async () => {
    // Desktop 1280x800: FloatingContact visible, MobileBottomBar hidden
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      const page = await context.newPage()
      try {
        await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(250)

        assert.equal(await page.locator('[data-testid="mobile-bottom-bar"]').isVisible(), false)
        const openBtn = page.locator('button[aria-label="Mở liên hệ nhanh"]')
        assert.equal(await openBtn.getAttribute('aria-expanded'), 'false')
        assert.equal(await page.locator('#quick-contact-options').count(), 0)

        await openBtn.click()
        const closeBtn = page.locator('button[aria-label="Đóng liên hệ nhanh"]')
        assert.equal(await closeBtn.getAttribute('aria-expanded'), 'true')
        assert.equal(await page.locator('#quick-contact-options').isVisible(), true)
        assert.equal(await page.locator('#quick-contact-options a[href^="tel:"]').isVisible(), true)
        assert.equal(await page.locator('#quick-contact-options a[href^="https://zalo.me/"]').isVisible(), true)
        assert.equal(await page.locator('#quick-contact-options a[href="/contact"]').isVisible(), true)

        await closeBtn.click()
        assert.equal(await openBtn.getAttribute('aria-expanded'), 'false')
        assert.equal(await page.locator('#quick-contact-options').count(), 0)

        await page.emulateMedia({ reducedMotion: 'reduce' })
        await openBtn.focus()
        await page.keyboard.press('Enter')
        const panelState = await page.evaluate(() => {
          const panel = document.querySelector('#quick-contact-options')
          const toast = document.querySelector('[data-testid="toast-container"]')
          return {
            opacity: panel ? getComputedStyle(panel).opacity : null,
            animationName: panel ? getComputedStyle(panel).animationName : null,
            animationDuration: panel ? getComputedStyle(panel).animationDuration : null,
            toastPointerEvents: toast ? getComputedStyle(toast).pointerEvents : null,
            scrollW: document.documentElement.scrollWidth,
            vw: window.innerWidth,
          }
        })
        assert.equal(panelState.opacity, '1')
        assert.ok(
          panelState.animationName === 'none' || parseFloat(panelState.animationDuration || '0') <= 0.001,
          `Expected reduced motion on panel: ${JSON.stringify(panelState)}`,
        )
        assert.equal(panelState.toastPointerEvents, 'none')
        assert.ok(panelState.scrollW <= panelState.vw, `Overflow at 1280: ${panelState.scrollW}`)
      } finally {
        await context.close()
      }
    }

    // Mobile 390x844 and 320x568: MobileBottomBar visible, FloatingContact hidden
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      const context = await browser.newContext({ viewport })
      const page = await context.newPage()
      try {
        await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(250)
        assert.equal(await page.locator('button[aria-label="Mở liên hệ nhanh"]').isVisible(), false)
        const bar = page.locator('[data-testid="mobile-bottom-bar"]')
        assert.equal(await bar.isVisible(), true)
        assert.equal(await bar.locator('a[href^="tel:"]').isVisible(), true)
        assert.equal(await bar.locator('a[href^="https://zalo.me/"]').isVisible(), true)
        const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
        assert.ok(scrollW <= viewport.width, `Overflow at ${viewport.width}: ${scrollW}`)
      } finally {
        await context.close()
      }
    }
  })
})
