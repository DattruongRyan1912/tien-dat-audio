import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { resolveArticleRelatedProducts } from '../src/lib/article-products'
import type { Product } from '../src/lib/data'

function makeProduct(overrides: Partial<Product> & Pick<Product, 'id' | 'name'>): Product {
  return {
    slug: overrides.id,
    category_id: 'loa-thung',
    brand_id: 'arf',
    price: 10_000_000,
    images: ['/uploads/sample.jpg'],
    specifications: {},
    description: 'Sample',
    features: [],
    inStock: true,
    featured: false,
    bestseller: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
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
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

function readSource(relPath: string) {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('TC-CONV-1: resolveArticleRelatedProducts preserves explicit order, deduplicates, and backfills deterministically', () => {
  const pOutOfStockBest = makeProduct({ id: 'p-oos-best', name: 'OOS Best', inStock: false, bestseller: true, featured: true })
  const pRegular = makeProduct({ id: 'p-regular', name: 'Regular', inStock: true, bestseller: false, featured: false })
  const pFeatured = makeProduct({ id: 'p-featured', name: 'Featured', inStock: true, bestseller: false, featured: true })
  const pBest = makeProduct({ id: 'p-best', name: 'Bestseller', inStock: true, bestseller: true, featured: false })
  const pBestFeatured = makeProduct({ id: 'p-best-feat', name: 'Best+Featured', inStock: true, bestseller: true, featured: true })
  const catalog = [pOutOfStockBest, pRegular, pFeatured, pBest, pBestFeatured]

  // Empty explicit IDs -> backfill 3 highest-scoring in-stock products
  assert.deepEqual(
    resolveArticleRelatedProducts([], catalog, 3).map((p) => p.id),
    ['p-best-feat', 'p-best', 'p-featured'],
  )

  // Single explicit ID -> preserved at index 0, backfilled with 2 non-duplicate top products
  assert.deepEqual(
    resolveArticleRelatedProducts(['p-regular'], catalog, 3).map((p) => p.id),
    ['p-regular', 'p-best-feat', 'p-best'],
  )

  // Duplicate & unknown IDs -> deduplicated, unknown ignored, backfilled to 3
  assert.deepEqual(
    resolveArticleRelatedProducts(['p-regular', 'p-regular', 'missing-id', 'p-featured'], catalog, 3).map((p) => p.id),
    ['p-regular', 'p-featured', 'p-best-feat'],
  )

  // More than limit explicit IDs -> exact first 3 explicit, no backfill
  assert.deepEqual(
    resolveArticleRelatedProducts(['p-regular', 'p-featured', 'p-best', 'p-best-feat'], catalog, 3).map((p) => p.id),
    ['p-regular', 'p-featured', 'p-best'],
  )

  // Small & empty catalogs
  assert.deepEqual(resolveArticleRelatedProducts([], [pRegular], 3).map((p) => p.id), ['p-regular'])
  assert.deepEqual(resolveArticleRelatedProducts(['p-regular'], [], 3), [])
})

test('TC-CONV-2: article GEO/AIO conversion CTAs, WCAG AA contrast, table scroll, and analytics hooks stay wired', () => {
  const markdownContent = readSource('src/components/content/MarkdownContent.tsx')
  assert.ok(markdownContent.includes('normalizeMarkdownMath(markdown)'), 'MarkdownContent must call normalizeMarkdownMath(markdown)')
  assert.ok(markdownContent.includes('overflow-x-auto'), 'MarkdownContent must wrap wide markdown tables with overflow-x-auto')

  const publicArticle = readSource('src/components/content/PublicArticle.tsx')
  assert.ok(publicArticle.includes('data-testid="article-quick-summary"'), 'PublicArticle must render Quick Summary strip')
  assert.ok(publicArticle.includes('data-testid="article-bottom-cta"'), 'PublicArticle must render upgraded bottom CTA')
  assert.doesNotMatch(
    publicArticle,
    /<SonicReveal[^>]*>[\s\S]{0,120}data-testid="article-quick-summary"/,
    'Quick Summary strip must be server-visible without SonicReveal wrapper',
  )
  assert.ok(publicArticle.includes('href="/products"'), 'PublicArticle must link directly to /products')
  assert.ok(publicArticle.includes('href="/combos"'), 'PublicArticle must link directly to /combos')
  assert.ok(publicArticle.includes('/contact?article='), 'PublicArticle must link to /contact?article=...')
  assert.ok(publicArticle.includes('zalo.me/') && publicArticle.includes('?text=') && publicArticle.includes('post.title'), 'PublicArticle Zalo CTA must pre-fill ?text= referencing post.title')
  assert.ok(publicArticle.includes('data-analytics-event="zalo_click"'), 'PublicArticle must track zalo_click')
  assert.ok(publicArticle.includes('data-analytics-event="article_cta"'), 'PublicArticle must track article_cta')
  assert.ok(publicArticle.includes('data-analytics-event="phone_click"'), 'PublicArticle must track phone_click')
  assert.ok(publicArticle.includes('data-post-id={post.id}'), 'PublicArticle CTAs must pass data-post-id={post.id}')
  assert.ok(!publicArticle.includes('#d32f2f'), 'PublicArticle must replace low-contrast #d32f2f with WCAG AA #b71c1c')
  assert.ok(publicArticle.includes('#b71c1c'), 'PublicArticle must use WCAG AA #b71c1c')
  assert.ok(publicArticle.includes('#0052cc'), 'PublicArticle must use WCAG AA #0052cc for Zalo buttons')
  assert.ok(publicArticle.includes('post.faqs.length > 0'), 'PublicArticle must only render real FAQs from post.faqs')

  // Mathematical WCAG 2.1 AA >= 4.5:1 verification
  assert.ok(contrastRatio('#b71c1c', '#fef2f2') >= 4.5, 'Expected #b71c1c on #fef2f2 >= 4.5:1')
  assert.ok(contrastRatio('#b71c1c', '#ffffff') >= 4.5, 'Expected #b71c1c on #ffffff >= 4.5:1')
  assert.ok(contrastRatio('#ffffff', '#b71c1c') >= 4.5, 'Expected #ffffff on #b71c1c >= 4.5:1')
  assert.ok(contrastRatio('#ffffff', '#0052cc') >= 4.5, 'Expected #ffffff on #0052cc >= 4.5:1')

  const articlePage = readSource('src/app/kien-thuc/[slug]/page.tsx')
  assert.ok(articlePage.includes('resolveArticleRelatedProducts('), 'ArticlePage must use resolveArticleRelatedProducts backfill')

  const productCard = readSource('src/components/sonic/SonicProductCard.tsx')
  assert.ok(productCard.includes('data-analytics-event="zalo_click"'), 'SonicProductCard Zalo button must track zalo_click')
  assert.ok(productCard.includes('data-product-id={product.id}'), 'SonicProductCard Zalo button must pass data-product-id')
  assert.ok(productCard.includes('aria-label={`Nhận báo giá ${productLabel} qua Zalo`}'), 'SonicProductCard must preserve WCAG 2.5.3 aria-label')

  const header = readSource('src/components/sonic/SonicHeader.tsx')
  const phoneTrackingMatches = header.match(/data-analytics-event="phone_click"/g) || []
  assert.ok(phoneTrackingMatches.length >= 2, `SonicHeader must track phone_click on both hotline links (found ${phoneTrackingMatches.length})`)
  assert.ok(header.includes('data-analytics-event="zalo_click"'), 'SonicHeader mobile Zalo link must track zalo_click')
})
