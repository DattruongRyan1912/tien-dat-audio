import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser, type Page } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const PUBLIC_ROUTES = [
  '/',
  '/loa-quang-ngai',
  '/products',
  '/combos',
  '/kien-thuc',
  '/contact',
  '/faq',
  '/about',
  '/brands',
  '/bai-viet',
]

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

async function measureHorizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const docScrollW = document.documentElement.scrollWidth
    const bodyScrollW = document.body.scrollWidth
    const offenders: Array<{ tag: string; cls: string; left: number; right: number; text: string }> = []

    for (const el of document.querySelectorAll('*')) {
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity || '1') === 0 ||
        rect.width === 0 ||
        rect.height === 0
      ) {
        continue
      }
      if (rect.left < -1 || rect.right > vw + 1) {
        let clippedByScrollParent = false
        let parent = el.parentElement
        while (parent && parent !== document.body && parent !== document.documentElement) {
          const ps = getComputedStyle(parent)
          if (['auto', 'scroll', 'hidden', 'clip'].includes(ps.overflowX)) {
            const pr = parent.getBoundingClientRect()
            if (pr.left >= -1 && pr.right <= vw + 1) {
              clippedByScrollParent = true
              break
            }
          }
          parent = parent.parentElement
        }
        if (!clippedByScrollParent) {
          offenders.push({
            tag: el.tagName,
            cls: String(el.className || '').slice(0, 80),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
          })
        }
      }
    }

    return { vw, docScrollW, bodyScrollW, offenders }
  })
}

test('Mobile horizontal overflow regression and interactive layout suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC1: zero horizontal overflow across all 10 public routes at 320x568 and 390x844', async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const page = await context.newPage()
    try {
      for (const route of PUBLIC_ROUTES) {
        for (const viewport of [
          { width: 320, height: 568 },
          { width: 390, height: 844 },
        ]) {
          await page.setViewportSize(viewport)
          const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' })
          assert.ok(response && response.status() < 400, `${route} returned ${response?.status()}`)
          await page.waitForTimeout(250)

          const metrics = await measureHorizontalOverflow(page)
          assert.ok(
            metrics.docScrollW <= viewport.width,
            `${route} @ ${viewport.width}px docScrollW=${metrics.docScrollW} > ${viewport.width}`,
          )
          assert.ok(
            metrics.bodyScrollW <= viewport.width,
            `${route} @ ${viewport.width}px bodyScrollW=${metrics.bodyScrollW} > ${viewport.width}`,
          )
          assert.equal(
            metrics.offenders.length,
            0,
            `${route} @ ${viewport.width}px offenders: ${JSON.stringify(metrics.offenders.slice(0, 5))}`,
          )
        }
      }
    } finally {
      await context.close()
    }
  })

  await t.test('TC2: homepage hero, trust badges, combo price row, toast geometry & desktop 1280x800', async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const page = await context.newPage()
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(250)

      const m320 = await page.evaluate(() => {
        const leftCol = document.querySelector('div.lg\\:col-span-7')?.getBoundingClientRect()
        const rightCol = document.querySelector('div.lg\\:col-span-5')?.getBoundingClientRect()
        const badges = Array.from(document.querySelectorAll('div.lg\\:col-span-7 .grid > div')).map((el) => {
          const r = el.getBoundingClientRect()
          return { left: r.left, right: r.right, scrollW: el.scrollWidth, clientW: el.clientWidth }
        })
        const price = Array.from(document.querySelectorAll('div.lg\\:col-span-5 span')).find((s) =>
          s.textContent?.includes('28.900.000'),
        )
        const priceRow = price?.parentElement?.getBoundingClientRect()
        const card = document.querySelector('div.lg\\:col-span-5 > div')?.getBoundingClientRect()
        const toast = document.querySelector('[data-testid="toast-container"]')
        const toastRect = toast?.getBoundingClientRect()
        return {
          leftCol: leftCol ? { left: leftCol.left, right: leftCol.right } : null,
          rightCol: rightCol ? { left: rightCol.left, right: rightCol.right } : null,
          badges,
          priceRowRight: priceRow?.right ?? null,
          cardRight: card?.right ?? null,
          toastRect: toastRect ? { left: toastRect.left, right: toastRect.right } : null,
          toastPointerEvents: toast ? getComputedStyle(toast).pointerEvents : null,
        }
      })

      assert.ok(m320.leftCol && m320.leftCol.left >= 0 && m320.leftCol.right <= 320.5)
      assert.ok(m320.rightCol && m320.rightCol.left >= 0 && m320.rightCol.right <= 320.5)
      assert.equal(m320.badges.length, 4)
      for (const b of m320.badges) {
        assert.ok(b.left >= 0 && b.right <= 320.5, `Badge out of bounds: ${JSON.stringify(b)}`)
        assert.ok(b.scrollW <= b.clientW + 1, `Badge internal overflow: ${JSON.stringify(b)}`)
      }
      assert.ok(
        m320.priceRowRight !== null && m320.cardRight !== null && m320.priceRowRight <= m320.cardRight + 1,
        `Price row ${m320.priceRowRight} overflows card ${m320.cardRight}`,
      )
      assert.ok(m320.toastRect && m320.toastRect.left >= 0 && m320.toastRect.right <= 320, `Toast @320: ${JSON.stringify(m320.toastRect)}`)
      assert.equal(m320.toastPointerEvents, 'none')

      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(150)
      const toast390 = await page.evaluate(() => {
        const r = document.querySelector('[data-testid="toast-container"]')?.getBoundingClientRect()
        return r ? { left: r.left, right: r.right } : null
      })
      assert.ok(toast390 && toast390.left >= 0 && toast390.right <= 390, `Toast @390: ${JSON.stringify(toast390)}`)

      await page.setViewportSize({ width: 1280, height: 800 })
      await page.waitForTimeout(200)
      const d1280 = await page.evaluate(() => {
        const searchVisible = Boolean(
          document.querySelector('input[aria-label="Tìm kiếm sản phẩm"]')?.getBoundingClientRect().width,
        )
        const hotlineTextVisible = Array.from(document.querySelectorAll('header a[href="tel:0934995657"] strong')).some(
          (el) => el.getBoundingClientRect().width > 0,
        )
        const toastRect = document.querySelector('[data-testid="toast-container"]')?.getBoundingClientRect()
        const hotlineTarget = document.querySelector('header a[aria-label="Gọi tư vấn báo giá 0934 995 657"]')
        let hotlineHitOk = false
        if (hotlineTarget) {
          const r = hotlineTarget.getBoundingClientRect()
          const hitEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          hotlineHitOk = Boolean(hitEl && hotlineTarget.contains(hitEl) && !hitEl.closest('[data-testid="toast-container"]'))
        }
        return {
          scrollW: document.documentElement.scrollWidth,
          searchVisible,
          hotlineTextVisible,
          hotlineHitOk,
          toastWidth: toastRect ? Math.round(toastRect.width) : null,
        }
      })
      assert.ok(d1280.scrollW <= 1280, `Desktop scrollW=${d1280.scrollW}`)
      assert.equal(d1280.searchVisible, true)
      assert.equal(d1280.hotlineTextVisible, true)
      assert.equal(d1280.hotlineHitOk, true, 'Desktop hotline must not be intercepted by ToastContainer')
      assert.equal(d1280.toastWidth, 384)
      assert.equal(await page.locator('header button[aria-label^="Chuyển sang giao diện"]').count(), 0)
      assert.equal(await page.locator('button[aria-label*="giao diện"]').count(), 0)
      assert.equal(await page.locator('button[title*="giao diện"]').count(), 0)
    } finally {
      await context.close()
    }
  })

  await t.test('TC3 & TC4: negative guards, sticky header, zero errors & real DOM interactions at 320x568', async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(250)

      // Sticky header & non-hidden overflowX guard
      const stickyCheck = await page.evaluate(() => {
        window.scrollTo(0, 600)
        const header = document.querySelector('header')
        return {
          docOverflowX: getComputedStyle(document.documentElement).overflowX,
          bodyOverflowX: getComputedStyle(document.body).overflowX,
          headerTop: header ? Math.round(header.getBoundingClientRect().top) : null,
        }
      })
      assert.notEqual(stickyCheck.docOverflowX, 'hidden')
      assert.notEqual(stickyCheck.bodyOverflowX, 'hidden')
      assert.ok(stickyCheck.headerTop !== null && Math.abs(stickyCheck.headerTop) <= 1, `Sticky top=${stickyCheck.headerTop}`)

      await page.evaluate(() => window.scrollTo(0, 0))

      // Blank search guard (expand collapsible mobile search first)
      await page.click('button[aria-label="Mở tìm kiếm"]')
      const searchInput = page.locator('input[aria-label="Tìm kiếm sản phẩm trên di động"]')
      await searchInput.waitFor({ state: 'visible' })
      await searchInput.fill('   ')
      await searchInput.press('Enter')
      await page.waitForTimeout(150)
      assert.equal(new URL(page.url()).pathname, '/')
      await page.click('button[aria-label="Đóng tìm kiếm"]')

      // TC4.1 Mobile menu open/close & no overflow while open
      await page.click('button[aria-label="Mở menu"]')
      await page.waitForTimeout(150)
      assert.equal(await page.locator('button[aria-label="Đóng menu"]').isVisible(), true)
      assert.equal(await page.locator('header a:has-text("Chat Zalo Báo Giá Ngay")').isVisible(), true)
      const menuOpenScrollW = await page.evaluate(() => document.documentElement.scrollWidth)
      assert.ok(menuOpenScrollW <= 320, `Menu open scrollW=${menuOpenScrollW}`)
      await page.click('button[aria-label="Đóng menu"]')
      await page.waitForTimeout(100)
      assert.equal(await page.locator('button[aria-label="Mở menu"]').isVisible(), true)

      // TC4.2 Theme toggle removed & ToastContainer does not intercept header controls
      assert.equal(await page.locator('header button[aria-label^="Chuyển sang giao diện"]').count(), 0)
      assert.equal(await page.locator('button[aria-label*="giao diện"]').count(), 0)
      assert.equal(await page.locator('button[title*="giao diện"]').count(), 0)

      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(100)
      const mobileState = await page.evaluate(() => {
        const root = document.documentElement
        const checks = ['button[aria-label="Mở menu"]', 'button[aria-label="Mở tìm kiếm"]'].map(
          (selector) => {
            const target = document.querySelector(selector)
            if (!target) return { selector, ok: false }
            const r = target.getBoundingClientRect()
            const hitEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            return {
              selector,
              ok: Boolean(hitEl && target.contains(hitEl) && !hitEl.closest('[data-testid="toast-container"]')),
            }
          },
        )
        return {
          theme: root.dataset.theme,
          hasLightClass: root.classList.contains('light'),
          hasDarkClass: root.classList.contains('dark'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          scrollW: root.scrollWidth,
          checks,
        }
      })
      assert.equal(mobileState.theme, 'light')
      assert.equal(mobileState.hasLightClass, true)
      assert.equal(mobileState.hasDarkClass, false)
      assert.equal(mobileState.bodyBg, 'rgb(244, 246, 248)')
      assert.ok(mobileState.scrollW <= 320, `Mobile scrollW=${mobileState.scrollW}`)
      for (const check of mobileState.checks) {
        assert.equal(check.ok, true, `Header control ${check.selector} must not be intercepted by ToastContainer`)
      }

      // TC4.2b Fresh mobile context with OS dark preference still lands in light mode without toggle
      const darkOsContext = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
      const darkOsPage = await darkOsContext.newPage()
      try {
        await darkOsPage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await darkOsPage.waitForTimeout(200)
        assert.equal(await darkOsPage.locator('header button[aria-label^="Chuyển sang giao diện"]').count(), 0)
        const darkOsState = await darkOsPage.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          hasLightClass: document.documentElement.classList.contains('light'),
          hasDarkClass: document.documentElement.classList.contains('dark'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          scrollW: document.documentElement.scrollWidth,
        }))
        assert.equal(darkOsState.theme, 'light')
        assert.equal(darkOsState.hasLightClass, true)
        assert.equal(darkOsState.hasDarkClass, false)
        assert.equal(darkOsState.bodyBg, 'rgb(244, 246, 248)')
        assert.ok(darkOsState.scrollW <= 390, `Dark OS mobile scrollW=${darkOsState.scrollW}`)
      } finally {
        await darkOsContext.close()
      }

      // TC4.3 Mobile search submission
      await page.click('button[aria-label="Mở tìm kiếm"]')
      await searchInput.waitFor({ state: 'visible' })
      await searchInput.fill('loa')
      await searchInput.press('Enter')
      await page.waitForURL('**/tim-kiem?q=loa', { timeout: 10000 })
      assert.equal(new URL(page.url()).pathname, '/tim-kiem')

      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })
})
