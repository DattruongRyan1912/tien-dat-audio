import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import brandsData from '../data/brands.json'
import categoriesData from '../data/categories.json'
import speakersData from '../data/products/speakers.json'
import type { Brand, Product } from '../src/lib/data'

function readSource(relPath: string) {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const channels = [0, 2, 4].map((offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

test('TC-CBF-1: buildKaraokeRecommendation & buildCalculatorZaloHref use real ARF setups and Zalo quote', async () => {
  const { buildKaraokeRecommendation, buildCalculatorZaloHref } = await import('../src/lib/karaoke-calculator')

  const cases = [
    { room: 'small' as const, budget: 'eco' as const, genre: 'family' as const, expectRoom: '<20m²', expectGenre: 'Gia đình / Bolero' },
    { room: 'medium' as const, budget: 'mid' as const, genre: 'all' as const, expectRoom: '20-35m²', expectGenre: 'Đa năng' },
    { room: 'large' as const, budget: 'vip' as const, genre: 'remix' as const, expectRoom: '>35m²', expectGenre: 'Remix' },
  ]

  for (const c of cases) {
    const rec = buildKaraokeRecommendation(c.room, c.budget, c.genre)
    const href = buildCalculatorZaloHref(c.room, c.budget, c.genre, rec)
    assert.match(rec.title, /ARF/)
    assert.doesNotMatch(rec.title, /Eco-01|TĐ-01|Pro-08/)
    assert.match(rec.quoteLabel, /Báo giá/i)
    assert.match(rec.quoteLabel, /Zalo/i)

    const combined = [rec.title, rec.quoteLabel, rec.advice, ...rec.specs, decodeURIComponent(href)].join(' ')
    assert.doesNotMatch(combined, /\d{1,3}\.\d{3}\.\d{3}\s*đ/i, `Unexpected fixed VND price in: ${combined}`)
    assert.doesNotMatch(combined, /\btriệu\b/i, `Unexpected price range word in: ${combined}`)

    assert.ok(href.startsWith('https://zalo.me/0934995657?text='), `Unexpected Zalo href: ${href}`)
    const decoded = decodeURIComponent(href.split('?text=')[1] || '')
    assert.ok(decoded.includes(rec.title), `Zalo text missing title: ${decoded}`)
    assert.ok(decoded.includes(c.expectRoom), `Zalo text missing room ${c.expectRoom}: ${decoded}`)
    assert.ok(decoded.includes(c.expectGenre), `Zalo text missing genre ${c.expectGenre}: ${decoded}`)

    if (c.genre === 'remix') {
      assert.match([rec.advice, ...rec.specs].join(' '), /SA15|sub/i, 'Remix recommendation must include ARF SA15 sub guidance')
    }
  }
})

test('TC-CBF-2: partitionStockedBrands ignores stale static productCount and partitions accurately', async () => {
  const { partitionStockedBrands } = await import('../src/lib/brand-catalog')
  const rawBrands = brandsData as Brand[]
  const rawProducts = (speakersData as unknown as { speakers: Product[] }).speakers

  // Case 2a: Real JSON fallback (stale productCount 15/12/10/6 on JBL/Sony/Bose/Pioneer)
  const part = partitionStockedBrands(rawBrands, rawProducts, 'all')
  assert.equal(part.stockedBrands.length, 1)
  assert.equal(part.stockedBrands[0].id, 'arf')
  assert.equal(part.stockedBrands[0].productCount, 6)
  assert.equal(part.totalStockedProducts, 6)
  assert.deepEqual(part.orderOnRequestBrands.map((b) => b.name).sort(), ['Bose', 'JBL', 'Pioneer', 'Sony'])

  // Case 2b: Empty arrays
  const empty = partitionStockedBrands([], [], 'all')
  assert.deepEqual(empty.stockedBrands, [])
  assert.deepEqual(empty.orderOnRequestBrands, [])
  assert.equal(empty.totalStockedProducts, 0)

  // Case 2c: Fake productCount 99 with 0 real products + sort orders
  const fakeBrands: Brand[] = [
    { id: 'z', name: 'Zeta', slug: 'zeta', logo: '', description: '', country: 'Vietnam', productCount: 99, featured: false, sortOrder: 1 },
    { id: 'b', name: 'Beta', slug: 'beta', logo: '', description: '', country: 'Germany', productCount: 0, featured: false, sortOrder: 2 },
    { id: 'a', name: 'Alpha', slug: 'alpha', logo: '', description: '', country: 'Japan', productCount: 0, featured: true, sortOrder: 3 },
  ]
  const fakeProducts: Product[] = [
    { ...rawProducts[0], id: 'p1', brand_id: 'b', brand: 'Beta' },
    { ...rawProducts[0], id: 'p2', brand_id: 'a', brand: 'Alpha' },
  ]
  assert.deepEqual(partitionStockedBrands(fakeBrands, fakeProducts, 'az').stockedBrands.map((b) => b.id), ['a', 'b'])
  assert.deepEqual(partitionStockedBrands(fakeBrands, fakeProducts, 'country').stockedBrands.map((b) => b.id), ['b', 'a'])
  assert.deepEqual(partitionStockedBrands(fakeBrands, fakeProducts, 'all').stockedBrands.map((b) => b.id), ['a', 'b'])
  assert.deepEqual(partitionStockedBrands(fakeBrands, fakeProducts, 'all').orderOnRequestBrands.map((b) => b.id), ['z'])
})

test('TC-CBF-3: Zalo quote consistency and analytics tracking across homepage, calculator, combo, product, and card', () => {
  const home = readSource('src/app/page.tsx')
  assert.match(home, /data-testid="hero-quote-row"/)
  assert.match(home, /Báo giá trọn gói qua Zalo/)
  for (const banned of ['28.900.000', '34.500.000', 'Tiết kiệm 5.6tr', 'TĐ-01', 'Crown, DBX']) {
    assert.ok(!home.includes(banned), `Homepage must not contain "${banned}"`)
  }
  assert.match(home, /data-analytics-event="zalo_click"/)
  assert.match(home, /data-analytics-event="phone_click"/)
  assert.match(home, /bg-\[#0052cc\]/)
  assert.match(home, /from-\[#b71c1c\]|bg-\[#b71c1c\]/)

  const calc = readSource('src/components/home/HomeKaraokeCalculator.tsx')
  assert.match(calc, /buildKaraokeRecommendation/)
  assert.match(calc, /buildCalculatorZaloHref/)
  assert.match(calc, /data-analytics-event="zalo_click"/)
  assert.match(calc, /data-analytics-event="phone_click"/)
  assert.doesNotMatch(calc, /28\.900\.000|14\.800\.000|52\.000\.000|Eco-01|TĐ-01|Pro-08/)

  const comboDetail = readSource('src/app/combos/[slug]/page.tsx')
  assert.doesNotMatch(comboDetail, /formatPrice\(/)
  assert.doesNotMatch(comboDetail, /combo\.comboPrice/)
  assert.match(comboDetail, /Báo giá trọn gói qua Zalo/)
  assert.match(comboDetail, /data-analytics-event="zalo_click"/)
  assert.match(comboDetail, /data-analytics-event="phone_click"/)
  assert.match(comboDetail, /bg-\[#0052cc\]/)
  assert.match(comboDetail, /bg-\[#b71c1c\]/)

  const productDetail = readSource('src/app/san-pham/[slug]/page.tsx')
  assert.doesNotMatch(productDetail, /formatPrice\(/)
  assert.doesNotMatch(productDetail, /product\.price|product\.salePrice/)
  assert.match(productDetail, /Báo giá tốt qua Zalo/)
  assert.match(productDetail, /data-analytics-event="zalo_click"/)
  assert.match(productDetail, /data-analytics-event="phone_click"/)
  assert.match(productDetail, /data-product-id=\{product\.id\}/)
  assert.match(productDetail, /bg-\[#0052cc\]/)
  assert.match(productDetail, /bg-\[#b71c1c\]/)

  const productCard = readSource('src/components/sonic/SonicProductCard.tsx')
  assert.doesNotMatch(productCard, /formatPrice\(/)
  assert.match(productCard, /Báo giá tốt qua Zalo/)
  assert.match(productCard, /bg-\[#0052cc\]/)
  assert.match(productCard, /text-\[#b71c1c\]/)
  assert.match(productCard, /bg-\[#d32f2f\][^"]*">\s*BÁN CHẠY #1/)
  assert.match(productCard, /bg-\[#0369a1\][^"]*">\s*TUYỂN CHỌN/)
  assert.match(productCard, /bg-\[#047857\][^"]*">\s*CHÍNH HÃNG 100%/)
  assert.match(productCard, /aria-label=\{`Nhận báo giá \$\{productLabel\} qua Zalo`\}/)
})

test('TC-CBF-4: /brands renders stocked brands only as links and keeps non-stocked brands unlinked', () => {
  const brandsPage = readSource('src/app/brands/page.tsx')
  assert.match(brandsPage, /partitionStockedBrands\(/)
  assert.match(brandsPage, /data-testid="stocked-brands-grid"/)
  assert.match(brandsPage, /data-testid="non-stocked-brands-note"/)
  assert.match(brandsPage, /data-analytics-event="zalo_click"/)
  assert.match(brandsPage, /data-analytics-event="phone_click"/)
  assert.match(brandsPage, /bg-\[#0052cc\]/)
  assert.match(brandsPage, /bg-\[#b71c1c\]/)

  const nonStockedSlice = brandsPage.slice(brandsPage.indexOf('data-testid="non-stocked-brands-note"'))
  const noteEnd = nonStockedSlice.indexOf('</section>')
  const noteBlock = noteEnd > 0 ? nonStockedSlice.slice(0, noteEnd) : nonStockedSlice
  assert.doesNotMatch(noteBlock, /\/thuong-hieu\//, 'Non-stocked brands note must not link to /thuong-hieu/')
})

test('TC-CBF-5: contextual Zalo CTAs on PublicArticle & /loa-quang-ngai meet WCAG AA contrast', () => {
  const article = readSource('src/components/content/PublicArticle.tsx')
  assert.doesNotMatch(article, /#d32f2f/)
  assert.match(article, /#b71c1c/)
  assert.match(article, /#0052cc/)
  assert.match(article, /rel="nofollow"/)
  assert.match(article, /data-post-id=\{post\.id\}/)
  assert.match(article, /m²/)
  assert.match(article, /ARF/)

  const landing = readSource('src/app/loa-quang-ngai/page.tsx')
  const roomIdx = landing.indexOf('data-testid="room-guide-cards"')
  const ctaIdx = landing.indexOf('data-testid="room-guide-zalo-cta"')
  assert.ok(roomIdx !== -1 && ctaIdx > roomIdx, 'room-guide-zalo-cta must appear inside room guide section after cards')
  const ctaBlock = landing.slice(ctaIdx, ctaIdx + 1200)
  assert.match(ctaBlock, /https:\/\/zalo\.me\//)
  assert.match(ctaBlock, /\?text=/)
  assert.match(ctaBlock, /data-analytics-event="zalo_click"/)
  assert.match(ctaBlock, /bg-\[#0052cc\]/)
  assert.match(ctaBlock, /text-white/)

  assert.ok(contrastRatio('#ffffff', '#0052cc') >= 4.5)
  assert.ok(contrastRatio('#ffffff', '#b71c1c') >= 4.5)
})

test('TC-CBF-6: editorial seeds align kw-q-031 title/index and fix all dead category links', () => {
  const manifest = JSON.parse(readSource('data/editorial-seeds/batch-1/manifest.json')) as {
    posts: Array<{ id: string; slug: string; title: string; seo: { noIndex: boolean } }>
  }
  const kw31 = manifest.posts.find((p) => p.id === 'kw-q-031')
  assert.ok(kw31, 'kw-q-031 missing in batch-1 manifest')
  assert.equal(kw31.slug, 'cach-chon-loa-nghe-nhac-cho-phong-khach')
  assert.equal(kw31.title, 'Công thức chọn công suất cục đẩy và loa: chuẩn RMS tránh cháy treble')
  assert.equal(kw31.seo.noIndex, false)

  const validCategoryIds = new Set((categoriesData as { categories: Array<{ id: string }> }).categories.map((c) => c.id))
  for (const batchDir of ['data/editorial-seeds/batch-1', 'data/editorial-seeds/batch-2']) {
    const absDir = path.join(process.cwd(), batchDir)
    for (const file of readdirSync(absDir).filter((f) => f.endsWith('.md'))) {
      const content = readFileSync(path.join(absDir, file), 'utf8')
      for (const [, catId] of content.matchAll(/\/products\?category=([a-z0-9-]+)/g)) {
        assert.ok(validCategoryIds.has(catId), `Invalid category "${catId}" in ${batchDir}/${file}`)
      }
    }
  }

  for (const deadFile of [
    'data/editorial-seeds/batch-2/tuning-digital-mixer.md',
    'data/editorial-seeds/batch-2/connecting-mixer-amp.md',
    'data/editorial-seeds/batch-2/wireless-mic-guide.md',
  ]) {
    assert.doesNotMatch(readSource(deadFile), /\/products\?category=(cuc-day|loa-sub|micro)\b/)
  }
})
