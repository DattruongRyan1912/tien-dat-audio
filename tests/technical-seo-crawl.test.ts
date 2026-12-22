import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import type { Combo } from '../src/lib/data'

function readSource(relPath: string) {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function makeCombo(overrides: Partial<Combo> = {}): Combo {
  return {
    id: 'combo-mock',
    title: 'Combo Mock',
    slug: 'combo-mock',
    type: 'image',
    thumbnail: '',
    media: { type: 'image', images: [] },
    description: 'Cấu hình thử nghiệm.',
    products: [],
    contentType: 'combo',
    tags: [],
    features: [],
    views: 0,
    likes: 0,
    shares: 0,
    comments: 0,
    createdAt: '2025-01-10T14:30:00Z',
    featured: false,
    status: 'active',
    ...overrides,
  }
}

test('TC-SEO-1: shouldNoFollowHref classifies clean, allowed single-param, sort/tracking/facet, and multi-param hrefs', async () => {
  const { shouldNoFollowHref } = await import('../src/lib/seo-crawl')

  // Clean paths, empty, hash fragments, trailing empty query
  for (const href of ['', '/', '/products', '/brands', '/bai-viet', '/contact', '/combos', '#du-toan-dan-karaoke', '/products?']) {
    assert.equal(shouldNoFollowHref(href), false, `Expected dofollow for "${href}"`)
  }

  // Sort, tracking/prefill, search, brand facet, social category
  for (const href of [
    '/products?sort=price-asc',
    '/products?brand=arf',
    '/products?search=loa',
    '/brands?sort=az',
    '/brands?sort=country',
    '/contact?product=ARF%20X12Pro&productId=arf-x12pro',
    '/contact?article=post-1',
    '/contact?post=social-1',
    '/tim-kiem?q=JBL',
    '/bai-viet?category=G%C3%B3c%20Audio',
    '/products?sort=price-asc#grid',
  ]) {
    assert.equal(shouldNoFollowHref(href), true, `Expected nofollow for "${href}"`)
  }

  // Allowed single params stay dofollow
  assert.equal(shouldNoFollowHref('/products?category=loa-thung', { allowSingleParams: ['category'] }), false)
  assert.equal(shouldNoFollowHref('/products?page=2', { allowSingleParams: ['page'] }), false)
  assert.equal(shouldNoFollowHref('/bai-viet?page=2', { allowSingleParams: ['page'] }), false)

  // Multi-param combinations, duplicate keys, empty values -> nofollow
  assert.equal(shouldNoFollowHref('/products?category=loa-thung&brand=arf', { allowSingleParams: ['category'] }), true)
  assert.equal(shouldNoFollowHref('/products?category=loa-thung&sort=price-asc', { allowSingleParams: ['category'] }), true)
  assert.equal(shouldNoFollowHref('/products?category=loa-thung&page=2', { allowSingleParams: ['page'] }), true)
  assert.equal(shouldNoFollowHref('/products?category=loa-thung&category=vang-so', { allowSingleParams: ['category'] }), true)
  assert.equal(shouldNoFollowHref('/products?category=', { allowSingleParams: ['category'] }), true)
  assert.equal(shouldNoFollowHref('/bai-viet?category=Tin&page=2', { allowSingleParams: ['page'] }), true)
})

test('TC-SEO-2: safeSitemapDate and buildComboSitemapEntries filter inactive combos and sanitize dates/images', async () => {
  const { safeSitemapDate, buildComboSitemapEntries } = await import('../src/lib/seo-crawl')

  const mockCombos: Combo[] = [
    makeCombo({
      id: 'c-a',
      slug: 'combo-a',
      status: 'active',
      updatedAt: '2025-09-28T14:58:55.970Z',
      createdAt: '2025-01-15T10:00:00Z',
      thumbnail: 'https://res.cloudinary.com/demo/a.webp',
    }),
    makeCombo({
      id: 'c-b',
      slug: 'combo-b',
      status: 'active',
      updatedAt: undefined,
      createdAt: '2025-01-10T14:30:00Z',
      thumbnail: '/images/combos/cafe-acoustic-thumb.jpg',
    }),
    makeCombo({
      id: 'c-c',
      slug: 'combo-c',
      status: 'active',
      updatedAt: 'not-a-date',
      createdAt: '',
      thumbnail: '/uploads/combo-c.jpg',
    }),
    makeCombo({ id: 'c-d', slug: 'combo-draft', status: 'draft' }),
    makeCombo({ id: 'c-e', slug: 'combo-archived', status: 'archived' }),
    makeCombo({ id: 'c-f', slug: '   ', status: 'active' }),
  ]

  const entries = buildComboSitemapEntries(
    mockCombos,
    'https://tiendataudioquangngai.id.vn/',
    '2026-01-01T00:00:00.000Z',
  )

  assert.equal(entries.length, 3)
  assert.deepEqual(
    entries.map((e) => e.url),
    [
      'https://tiendataudioquangngai.id.vn/combos/combo-a',
      'https://tiendataudioquangngai.id.vn/combos/combo-b',
      'https://tiendataudioquangngai.id.vn/combos/combo-c',
    ],
  )
  assert.equal(entries[0].lastModified instanceof Date && entries[0].lastModified.toISOString(), '2025-09-28T14:58:55.970Z')
  assert.deepEqual(entries[0].images, ['https://res.cloudinary.com/demo/a.webp'])
  assert.equal(entries[1].lastModified instanceof Date && entries[1].lastModified.toISOString(), '2025-01-10T14:30:00.000Z')
  assert.equal(entries[1].images, undefined)
  assert.equal(entries[2].lastModified instanceof Date && entries[2].lastModified.toISOString(), '2026-01-01T00:00:00.000Z')
  assert.deepEqual(entries[2].images, ['https://tiendataudioquangngai.id.vn/uploads/combo-c.jpg'])
  assert.equal(safeSitemapDate('invalid', 'also-invalid').getTime(), 0)
})

test('TC-SEO-3: sitemap() includes active combo detail URLs with valid dates and zero query/search/duplicate URLs', async () => {
  const prevMongo = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const { default: sitemap } = await import('../src/app/sitemap')
    const entries = await sitemap()
    const urls = entries.map((entry) => entry.url)

    assert.ok(urls.includes('https://tiendataudioquangngai.id.vn/combos'), 'Missing /combos in sitemap')
    assert.ok(
      urls.includes('https://tiendataudioquangngai.id.vn/combos/combo-karaoke-gia-dinh-premium'),
      'Missing /combos/combo-karaoke-gia-dinh-premium in sitemap',
    )
    assert.ok(
      urls.includes('https://tiendataudioquangngai.id.vn/combos/combo-cafe-acoustic-chuyen-nghiep'),
      'Missing /combos/combo-cafe-acoustic-chuyen-nghiep in sitemap',
    )

    for (const entry of entries.filter((item) => item.url.includes('/combos/'))) {
      assert.ok(entry.lastModified instanceof Date, `Expected Date lastModified for ${entry.url}`)
      assert.ok(Number.isFinite(entry.lastModified.getTime()) && entry.lastModified.getTime() > 0, `Invalid date for ${entry.url}`)
    }

    assert.deepEqual(urls.filter((url) => url.includes('?')), [], 'Sitemap must not include query-param URLs')
    assert.deepEqual(urls.filter((url) => url.includes('/tim-kiem')), [], 'Sitemap must not include /tim-kiem')
    assert.equal(new Set(urls).size, urls.length, 'Sitemap must not include duplicate URLs')
  } finally {
    if (prevMongo === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevMongo
  }
})

test('TC-SEO-4: source contract guards for dead budget links, search robots, nofollow links, and robots.txt', () => {
  const homeSource = readSource('src/app/page.tsx')
  assert.doesNotMatch(homeSource, /budget=/)
  assert.match(homeSource, /id="du-toan-dan-karaoke"/)
  assert.match(homeSource, /href="#du-toan-dan-karaoke"/)
  assert.match(homeSource, /href="\/combos"/)

  const searchSource = readSource('src/app/tim-kiem/page.tsx')
  assert.match(searchSource, /index:\s*false/)
  assert.match(searchSource, /follow:\s*true/)
  assert.match(searchSource, /canonical:\s*['"]\/tim-kiem['"]/)
  assert.match(searchSource, /href=\{`\/tim-kiem\?q=[\s\S]{0,160}rel="nofollow"/)
  assert.match(searchSource, /href=\{`\/products\?search=[\s\S]{0,160}rel="nofollow"/)

  for (const relPath of [
    'src/app/san-pham/[slug]/page.tsx',
    'src/components/content/PublicArticle.tsx',
    'src/app/bai-viet/[slug]/page.tsx',
    'src/components/social/SocialPostCard.tsx',
  ]) {
    const src = readSource(relPath)
    assert.match(src, /rel="nofollow"/, `${relPath} must mark targeted query-param link rel="nofollow"`)
  }

  const robotsSource = readSource('src/app/robots.ts')
  assert.doesNotMatch(robotsSource, /\/tim-kiem/)
})
