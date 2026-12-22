import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3194'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

test('Technical SEO & GSC crawl optimization E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-SEO-1: /sitemap.xml, /robots.txt, and /combos/[slug] HTTP contracts', async () => {
    const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`)
    assert.equal(sitemapRes.status, 200)
    const sitemapXml = await sitemapRes.text()

    const locs = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1])
    assert.ok(locs.some((loc) => loc.endsWith('/combos')), 'Expected /combos in sitemap.xml')
    assert.ok(
      locs.some((loc) => loc.endsWith('/combos/combo-karaoke-gia-dinh-premium')),
      'Expected /combos/combo-karaoke-gia-dinh-premium in sitemap.xml',
    )
    assert.ok(
      locs.some((loc) => loc.endsWith('/combos/combo-cafe-acoustic-chuyen-nghiep')),
      'Expected /combos/combo-cafe-acoustic-chuyen-nghiep in sitemap.xml',
    )
    assert.ok(!locs.some((loc) => loc.includes('/tim-kiem')), 'Sitemap must not include /tim-kiem')
    assert.ok(!locs.some((loc) => loc.includes('?')), 'Sitemap must not include query params')

    const comboBlocks = Array.from(sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g))
      .map((m) => m[1])
      .filter((block) => block.includes('/combos/'))
    assert.ok(comboBlocks.length >= 2, `Expected >= 2 combo <url> blocks, got ${comboBlocks.length}`)
    for (const block of comboBlocks) {
      assert.doesNotMatch(block, /1970-01-01/, `Combo sitemap entry fell back to epoch: ${block}`)
    }

    const robotsRes = await fetch(`${BASE_URL}/robots.txt`)
    assert.equal(robotsRes.status, 200)
    const robotsTxt = await robotsRes.text()
    assert.doesNotMatch(robotsTxt, /Disallow:\s*\/tim-kiem/i)

    for (const slug of ['combo-karaoke-gia-dinh-premium', 'combo-cafe-acoustic-chuyen-nghiep']) {
      const res = await fetch(`${BASE_URL}/combos/${slug}`)
      assert.equal(res.status, 200, `Expected 200 for /combos/${slug}`)
      const html = await res.text()
      const canonMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)
      assert.ok(canonMatch && canonMatch[1].endsWith(`/combos/${slug}`), `Canonical mismatch for /combos/${slug}: ${canonMatch?.[1]}`)
    }
  })

  await t.test('TC-E2E-SEO-2: homepage removes dead budget= links and wires anchor + /combos navigation', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    try {
      const res = await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      assert.equal(res?.status(), 200)

      assert.equal(await page.locator('a[href*="budget="]').count(), 0, 'Homepage must have zero budget= links')

      await page.locator('a[href="#du-toan-dan-karaoke"]').click()
      await page.waitForFunction(() => window.location.hash === '#du-toan-dan-karaoke')
      assert.equal(await page.locator('#du-toan-dan-karaoke').count(), 1)

      const combosPill = page.locator('main a[href="/combos"]').first()
      assert.equal(await combosPill.isVisible(), true)
      await combosPill.click()
      await page.waitForURL('**/combos')
      assert.ok(page.url().endsWith('/combos'))

      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-SEO-3: /tim-kiem and /tim-kiem?q=ARF emit noindex, follow and nofollow internal search links', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    try {
      await page.goto(`${BASE_URL}/tim-kiem`, { waitUntil: 'networkidle' })
      const emptyMeta = await page.evaluate(() => ({
        robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
        tagRels: Array.from(document.querySelectorAll('a[href^="/tim-kiem?q="]')).map((a) => a.getAttribute('rel') || ''),
      }))
      assert.match(emptyMeta.robots, /noindex/i)
      assert.match(emptyMeta.robots, /follow/i)
      assert.ok(emptyMeta.canonical.endsWith('/tim-kiem'), `Expected canonical ending /tim-kiem, got ${emptyMeta.canonical}`)
      assert.ok(emptyMeta.tagRels.length >= 5, `Expected >= 5 suggestion tags, got ${emptyMeta.tagRels.length}`)
      for (const rel of emptyMeta.tagRels) {
        assert.match(rel, /nofollow/i, `Expected nofollow on /tim-kiem?q= tag, got "${rel}"`)
      }

      // Real form submit
      await page.fill('input[name="q"]', 'ARF')
      await page.click('form[action="/tim-kiem"] button[type="submit"]')
      await page.waitForURL('**/tim-kiem?q=ARF')
      await page.waitForLoadState('networkidle')

      const resultMeta = await page.evaluate(() => ({
        robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
        searchCatalogRels: Array.from(document.querySelectorAll('a[href^="/products?search="]')).map((a) => a.getAttribute('rel') || ''),
        productRels: Array.from(document.querySelectorAll('a[href^="/san-pham/"]')).map((a) => a.getAttribute('rel') || ''),
      }))
      assert.match(resultMeta.robots, /noindex/i)
      assert.match(resultMeta.robots, /follow/i)
      assert.ok(resultMeta.canonical.endsWith('/tim-kiem'), `Expected canonical ending /tim-kiem, got ${resultMeta.canonical}`)
      assert.ok(resultMeta.searchCatalogRels.length >= 1, 'Expected /products?search= link')
      for (const rel of resultMeta.searchCatalogRels) {
        assert.match(rel, /nofollow/i)
      }
      assert.ok(resultMeta.productRels.length >= 1, 'Expected product result links')
      for (const rel of resultMeta.productRels) {
        assert.doesNotMatch(rel, /nofollow/i, `Product links must stay dofollow, got "${rel}"`)
      }

      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })

  await t.test('TC-E2E-SEO-4: rel=nofollow matrix on /products, /brands, /san-pham, /kien-thuc, and /bai-viet', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    try {
      // 1. /products
      await page.goto(`${BASE_URL}/products`, { waitUntil: 'networkidle' })
      const prodAudit = await page.evaluate(() => ({
        sortAsc: document.querySelector('a[href="/products?sort=price-asc"]')?.getAttribute('rel') || '',
        sortDesc: document.querySelector('a[href="/products?sort=price-desc"]')?.getAttribute('rel') || '',
        sortName: document.querySelector('a[href="/products?sort=name"]')?.getAttribute('rel') || '',
        featured: Array.from(document.querySelectorAll('a[href="/products"]'))
          .find((a) => (a.textContent || '').trim() === 'Nổi bật')
          ?.getAttribute('rel') || '',
        brandRels: Array.from(document.querySelectorAll('aside a[href^="/products?brand="]')).map((a) => a.getAttribute('rel') || ''),
        catLoaThung: document.querySelector('a[href="/products?category=loa-thung"]')?.getAttribute('rel') || '',
      }))
      assert.match(prodAudit.sortAsc, /nofollow/)
      assert.match(prodAudit.sortDesc, /nofollow/)
      assert.match(prodAudit.sortName, /nofollow/)
      assert.doesNotMatch(prodAudit.featured, /nofollow/)
      assert.ok(prodAudit.brandRels.length >= 1, 'Expected at least 1 brand facet link')
      for (const rel of prodAudit.brandRels) assert.match(rel, /nofollow/)
      assert.doesNotMatch(prodAudit.catLoaThung, /nofollow/)

      // Click sort -> combined category+sort links become nofollow
      await page.click('a[href="/products?sort=price-asc"]')
      await page.waitForURL('**/products?sort=price-asc')
      await page.waitForLoadState('networkidle')
      const comboCatRels = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href*="category="][href*="sort=price-asc"]')).map((a) => a.getAttribute('rel') || ''),
      )
      assert.ok(comboCatRels.length >= 1, 'Expected combined category+sort links')
      for (const rel of comboCatRels) assert.match(rel, /nofollow/)

      // 2. /brands
      await page.goto(`${BASE_URL}/brands`, { waitUntil: 'networkidle' })
      const brandsAudit = await page.evaluate(() => ({
        sortAz: document.querySelector('a[href="/brands?sort=az"]')?.getAttribute('rel') || '',
        sortCountry: document.querySelector('a[href="/brands?sort=country"]')?.getAttribute('rel') || '',
        allBrands: Array.from(document.querySelectorAll('a[href="/brands"]'))
          .find((a) => (a.textContent || '').trim() === 'Nổi bật')
          ?.getAttribute('rel') || '',
        brandPages: Array.from(document.querySelectorAll('a[href^="/thuong-hieu/"]')).map((a) => a.getAttribute('rel') || ''),
      }))
      assert.match(brandsAudit.sortAz, /nofollow/)
      assert.match(brandsAudit.sortCountry, /nofollow/)
      assert.doesNotMatch(brandsAudit.allBrands, /nofollow/)
      assert.ok(brandsAudit.brandPages.length >= 1)
      for (const rel of brandsAudit.brandPages) assert.doesNotMatch(rel, /nofollow/)

      // 3. /san-pham/arf-x12pro -> click /contact?product=
      await page.goto(`${BASE_URL}/san-pham/arf-x12pro`, { waitUntil: 'networkidle' })
      const contactLink = page.locator('a[href^="/contact?product="]').first()
      assert.match((await contactLink.getAttribute('rel')) || '', /nofollow/)
      await contactLink.click()
      await page.waitForURL('**/contact?product=*')
      await page.waitForLoadState('networkidle')
      assert.equal(await page.locator('#contact-interest').inputValue(), 'ARF X12Pro')

      // 4. /kien-thuc/... -> article bottom CTA
      await page.goto(`${BASE_URL}/kien-thuc/cach-chon-loa-phu-hop-cho-khong-gian-nghe-nhac-tai-gia`, { waitUntil: 'networkidle' })
      const articleCta = page.locator('[data-testid="article-bottom-cta"] a[href^="/contact?article="]').first()
      assert.match((await articleCta.getAttribute('rel')) || '', /nofollow/)
      assert.equal(await articleCta.getAttribute('data-analytics-event'), 'article_cta')

      // 5. /bai-viet
      await page.goto(`${BASE_URL}/bai-viet`, { waitUntil: 'networkidle' })
      const socialAudit = await page.evaluate(() => ({
        allChip: Array.from(document.querySelectorAll('nav a[href="/bai-viet"]'))
          .find((a) => (a.textContent || '').trim() === 'Tất cả')
          ?.getAttribute('rel') || '',
        catLinks: Array.from(document.querySelectorAll('a[href^="/bai-viet?category="]')).map((a) => a.getAttribute('rel') || ''),
      }))
      assert.doesNotMatch(socialAudit.allChip, /nofollow/)
      assert.ok(socialAudit.catLinks.length >= 1, 'Expected category filter links on /bai-viet')
      for (const rel of socialAudit.catLinks) assert.match(rel, /nofollow/)

      assert.deepEqual(runtimeErrors, [])
    } finally {
      await context.close()
    }
  })
})
