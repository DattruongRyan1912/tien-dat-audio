import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  buildProductsCsv,
  computeQuoteTotals,
  escapeCsvCell,
  filterAdminProducts,
  formatQuoteZaloText,
  isAdminNavActive,
  resolveAdminBreadcrumb,
} from '@/lib/admin-ui-helpers'
import {
  MAX_PRODUCT_PRICE,
  resolveProductUpdateSlug,
  validateProductUpdatePayload,
} from '@/lib/admin-products-policy'
import {
  buildClarityRecordingsUrl,
  computePeriodDelta,
  formatPeriodDelta,
  parseDashboardDays,
} from '@/lib/analytics-insights'
import { getGrowthDashboard } from '@/lib/analytics-repository'
import { getPostReadinessWarnings } from '@/lib/content-seo'
import type { ContentPost } from '@/lib/content-types'
import { detectRawLatex } from '@/lib/markdown'

function readSource(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function makePost(overrides: Partial<ContentPost> = {}): ContentPost {
  const now = '2026-12-21T00:00:00.000Z'
  return {
    id: 'post-1',
    title: 'Hướng dẫn chọn loa bookshelf phù hợp phòng khách',
    slug: 'huong-dan-chon-loa-bookshelf',
    excerpt: 'Hướng dẫn thực tế cách phối ghép loa bookshelf theo diện tích phòng và công suất ampli.',
    bodyMarkdown: '## Nội dung\n\nPhòng 20m², loa 8Ω, ngân sách $500 - $1000.',
    category: 'Kiến thức âm thanh',
    tags: ['loa'],
    author: 'Tiến Đạt Audio',
    reviewer: 'Admin',
    featuredImage: '',
    gallery: [],
    primaryKeywordId: '',
    keywordIds: [],
    relatedProductIds: [],
    relatedPostIds: [],
    faqs: [],
    seo: {
      metaTitle: '',
      metaDescription: '',
      canonicalPath: '',
      ogTitle: '',
      ogDescription: '',
      ogImage: '',
      noIndex: false,
    },
    seoResearch: {
      researchedAt: null,
      articleType: 'How-to',
      primaryKeyword: '',
      secondaryKeywords: [],
      semanticTerms: [],
      questionKeywords: [],
      longTailKeywords: [],
      commercialModifiers: [],
      entities: [],
      primaryIntent: '',
      secondaryIntent: '',
      serpObservations: [],
      cannibalizationNotes: [],
      clusterRole: 'unassigned',
      sourceCount: 0,
      sources: [],
      imagePlan: [],
    },
    status: 'draft',
    scheduledAt: null,
    publishedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    version: 1,
    readingTime: 3,
    ...overrides,
  }
}

test('TC-MOB-1: detectRawLatex and getPostReadinessWarnings avoid currency/code false positives and check boundaries', () => {
  assert.ok(detectRawLatex('$$R_{\\text{tổng}} = \\frac{8 \\times 8}{8 + 8} = 4\\Omega$$').length >= 1)
  assert.equal(detectRawLatex('Phòng $15\\text{m}^2$ và $\\Omega$').length, 2)

  for (const bare of ['\\frac{1}{2}', '\\sqrt{2}', '\\sqrt[3]{8}', '4m \\times 6m', '\\text{RMS}', '\\mathrm{dB}']) {
    assert.ok(detectRawLatex(bare).length >= 1, `Expected bare LaTeX detection for: ${bare}`)
  }

  // Currency false positives
  assert.deepEqual(
    detectRawLatex('Giá $500 một đôi. Từ $500 đến $1000. Gói $50-$100. Ngân sách $1,200 - $2,500. Giá \\$500 đến \\$800.'),
    [],
  )

  // Code regions
  assert.deepEqual(detectRawLatex('`$15\\text{m}^2$ \\frac{1}{2}`'), [])
  assert.deepEqual(detectRawLatex('```latex\n$$\\frac{a}{b}$$\n\\sqrt{x}\n```'), [])
  assert.deepEqual(detectRawLatex('~~~\n$x^2$ \\times\n~~~'), [])

  // Non-LaTeX backslashes, Unicode, empty, unclosed block
  assert.deepEqual(detectRawLatex(''), [])
  assert.deepEqual(detectRawLatex('C:\\Users\\Audio\\demo.wav'), [])
  assert.deepEqual(detectRawLatex('C:\\text\\file.txt'), [])
  assert.deepEqual(detectRawLatex('\\timeshare'), [])
  assert.deepEqual(detectRawLatex('Loa 8Ω 200W RMS, 20m², 100%.'), [])
  assert.deepEqual(detectRawLatex('$$x + y'), [])

  const blankWarnings = getPostReadinessWarnings(makePost({ bodyMarkdown: '$$x^2$$' }))
  assert.deepEqual(
    blankWarnings.map((w) => [w.id, w.severity]),
    [
      ['raw-latex', 'warning'],
      ['meta-title', 'warning'],
      ['meta-description', 'warning'],
      ['missing-related-products', 'info'],
      ['missing-faqs', 'info'],
    ],
  )

  // metaTitle length boundaries: 19/20/65/66
  assert.ok(getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaTitle: 'a'.repeat(19) } })).some((w) => w.id === 'meta-title'))
  assert.ok(!getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaTitle: 'a'.repeat(20) } })).some((w) => w.id === 'meta-title'))
  assert.ok(!getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaTitle: 'a'.repeat(65) } })).some((w) => w.id === 'meta-title'))
  assert.ok(getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaTitle: 'a'.repeat(66) } })).some((w) => w.id === 'meta-title'))

  // metaDescription length boundaries: 79/80/165/166
  assert.ok(getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaDescription: 'b'.repeat(79) } })).some((w) => w.id === 'meta-description'))
  assert.ok(!getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaDescription: 'b'.repeat(80) } })).some((w) => w.id === 'meta-description'))
  assert.ok(!getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaDescription: 'b'.repeat(165) } })).some((w) => w.id === 'meta-description'))
  assert.ok(getPostReadinessWarnings(makePost({ seo: { ...makePost().seo, metaDescription: 'b'.repeat(166) } })).some((w) => w.id === 'meta-description'))

  // Whitespace-only FAQ still warns
  assert.ok(
    getPostReadinessWarnings(makePost({ faqs: [{ id: '1', question: '  ', answer: '' }] })).some((w) => w.id === 'missing-faqs'),
  )

  // Complete clean post returns []
  const complete = makePost({
    relatedProductIds: ['p1'],
    faqs: [{ id: '1', question: 'Có lắp đặt tận nơi không?', answer: 'Có tại Quảng Ngãi.' }],
    seo: {
      ...makePost().seo,
      metaTitle: 'a'.repeat(40),
      metaDescription: 'b'.repeat(120),
    },
    bodyMarkdown: 'Phòng 20m², loa 8Ω, ngân sách $500 - $1000.',
  })
  assert.deepEqual(getPostReadinessWarnings(complete), [])
})

test('TC-MOB-2: dashboard days parsing, period deltas, Clarity URL safety, and repository comparison fallback', async () => {
  assert.equal(parseDashboardDays('7'), 7)
  assert.equal(parseDashboardDays(7), 7)
  assert.equal(parseDashboardDays('30'), 30)
  assert.equal(parseDashboardDays(30), 30)
  assert.equal(parseDashboardDays('90'), 90)
  assert.equal(parseDashboardDays(90), 90)
  assert.equal(parseDashboardDays(' 7 '), 7)
  for (const invalid of ['', '14', '7d', '7.5', -7, 0, 365, Number.NaN, null, undefined, ['7'], {}]) {
    assert.equal(parseDashboardDays(invalid), 30, `Expected default 30 for ${JSON.stringify(invalid)}`)
  }

  assert.deepEqual(computePeriodDelta(15, 10), { delta: 5, percent: 50 })
  assert.deepEqual(computePeriodDelta(8, 10), { delta: -2, percent: -20 })
  assert.deepEqual(computePeriodDelta(10, 10), { delta: 0, percent: 0 })
  assert.deepEqual(computePeriodDelta(5, 0), { delta: 5, percent: null })
  assert.deepEqual(computePeriodDelta(0, 0), { delta: 0, percent: null })
  assert.deepEqual(computePeriodDelta(33.3, 25.1), { delta: 8.2, percent: 32.7 })
  assert.deepEqual(computePeriodDelta(Number.NaN, 10), { delta: -10, percent: -100 })
  assert.deepEqual(computePeriodDelta(5, Number.NaN), { delta: 5, percent: null })

  assert.equal(formatPeriodDelta(computePeriodDelta(15, 10)), '+5 (+50%)')
  assert.equal(formatPeriodDelta(computePeriodDelta(8, 10)), '-2 (-20%)')
  assert.equal(formatPeriodDelta(computePeriodDelta(5, 0)), '+5')
  assert.equal(formatPeriodDelta(computePeriodDelta(0, 0)), '0')
  assert.ok(!formatPeriodDelta(computePeriodDelta(Number.NaN, 0)).includes('NaN'))
  assert.ok(!formatPeriodDelta(computePeriodDelta(10, 0)).includes('Infinity'))

  assert.equal(
    buildClarityRecordingsUrl('AbCd123456'),
    'https://clarity.microsoft.com/projects/view/AbCd123456/recordings',
  )
  for (const bad of ['', '12345', 'abc" onload=alert(1)', '../admin', undefined]) {
    assert.equal(buildClarityRecordingsUrl(bad), null)
  }

  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const d999 = await getGrowthDashboard(999)
    assert.equal(d999.days, 30)
    assert.equal(d999.comparison.previousSessions, 0)
    assert.equal(d999.comparison.previousLeads, 0)
    assert.equal(d999.comparison.previousZaloClicks, 0)
    assert.equal(d999.comparison.previousPhoneClicks, 0)
    assert.equal(d999.comparison.previousContactIntentSessions, 0)
    assert.equal(d999.comparison.previousContactIntentRate, 0)
    assert.deepEqual(d999.comparison.deltas.sessions, { delta: 0, percent: null })

    assert.equal((await getGrowthDashboard(7)).days, 7)
    assert.equal((await getGrowthDashboard(90)).days, 90)
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

test('TC-MOB-3: partial PUT product policy preserves slug, strips immutable fields, and rejects invalid types', () => {
  assert.deepEqual(validateProductUpdatePayload({ price: 15_500_000 }), {
    ok: true,
    patch: { price: 15_500_000 },
  })
  assert.equal(resolveProductUpdateSlug({ bodySlug: undefined, bodyName: undefined, previousSlug: 'loa-jbl-630' }), 'loa-jbl-630')

  assert.deepEqual(validateProductUpdatePayload({ inStock: false }), {
    ok: true,
    patch: { inStock: false },
  })
  assert.equal(validateProductUpdatePayload({ price: 0 }).ok, true)
  assert.equal(validateProductUpdatePayload({ price: MAX_PRODUCT_PRICE }).ok, true)

  assert.equal(
    resolveProductUpdateSlug({ bodySlug: undefined, bodyName: 'Loa JBL Mới', previousSlug: 'loa-jbl-cu' }),
    'loa-jbl-moi',
  )
  assert.equal(
    resolveProductUpdateSlug({ bodySlug: 'custom-slug', bodyName: 'Loa JBL Mới', previousSlug: 'loa-jbl-cu' }),
    'custom-slug',
  )
  assert.equal(
    resolveProductUpdateSlug({ bodySlug: '!!!', bodyName: 'Loa JBL Mới', previousSlug: 'loa-jbl-cu' }),
    'loa-jbl-cu',
  )

  const stripped = validateProductUpdatePayload({ price: 1000, id: 'hack', _id: 'hack', createdAt: '1999' })
  assert.deepEqual(stripped, { ok: true, patch: { price: 1000 } })

  for (const invalid of [
    null,
    [],
    {},
    { price: -1 },
    { price: MAX_PRODUCT_PRICE + 1 },
    { price: Number.NaN },
    { price: Number.POSITIVE_INFINITY },
    { price: '10000' },
    { price: null },
    { inStock: 'false' },
    { inStock: 'true' },
    { inStock: 1 },
    { inStock: 0 },
    { name: '   ' },
    { slug: 123 },
    { salePrice: -50 },
  ]) {
    assert.equal(validateProductUpdatePayload(invalid).ok, false, `Expected invalid patch to fail: ${JSON.stringify(invalid)}`)
  }
})

test('TC-MOB-4: product filtering, OWASP formula-safe CSV escaping, and single-BOM CSV builder', () => {
  const products = [
    { id: '1', name: 'Loa JBL Studio 630', slug: 'loa-jbl-630', category_id: 'c1', category: 'Loa bookshelf', brand_id: 'b1', brand: 'JBL', price: 18_500_000, inStock: true },
    { id: '2', name: 'Amply Denon PMA-600NE', slug: 'amply-denon', category_id: 'c2', category: 'Amply', brand_id: 'b2', brand: 'Denon', price: 11_900_000, inStock: false },
    { id: '3', name: "=CMD|' /C calc'!A0", slug: 'cmd-test', category_id: 'c1', category: 'Loa bookshelf', brand_id: 'b1', brand: 'JBL', price: 0, inStock: true },
  ]
  const snapshot = JSON.stringify(products)

  assert.deepEqual(
    filterAdminProducts(products, { search: 'jbl', categoryId: 'c1', brandId: 'b1', stock: 'in_stock' }).map((p) => p.id),
    ['1', '3'],
  )
  assert.deepEqual(
    filterAdminProducts(products, { search: 'denon', categoryId: '', brandId: '', stock: 'out_of_stock' }).map((p) => p.id),
    ['2'],
  )
  assert.equal(JSON.stringify(products), snapshot)

  assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0")
  assert.equal(escapeCsvCell('+2+5'), "'+2+5")
  assert.equal(escapeCsvCell('-2+5'), "'-2+5")
  assert.equal(escapeCsvCell('@SUM(1+1)'), "'@SUM(1+1)")
  assert.equal(escapeCsvCell('\t=1+1'), "'\t=1+1")
  assert.equal(escapeCsvCell('\r=1+1'), "\"'\r=1+1\"")
  assert.equal(
    escapeCsvCell('  =HYPERLINK("http://evil.example","Click")'),
    "\"'  =HYPERLINK(\"\"http://evil.example\"\",\"\"Click\"\")\"",
  )
  assert.equal(escapeCsvCell('Loa "Studio", 2026\nDòng 2'), '"Loa ""Studio"", 2026\nDòng 2"')
  assert.equal(escapeCsvCell(null), '')
  assert.equal(escapeCsvCell(undefined), '')

  const csv = buildProductsCsv([
    { id: 'p1', name: '=SUM(A1)', slug: 'sum', category: 'Loa', brand: 'JBL', price: 1000, inStock: true },
    { id: 'p2', name: 'Amply', slug: 'amply', category: 'Amply', brand: 'Denon', price: 0, inStock: false },
  ])
  assert.equal(csv.startsWith('\uFEFF'), true)
  assert.equal(csv.startsWith('\uFEFF\uFEFF'), false)
  assert.ok(csv.includes('ID,Tên sản phẩm,Slug,Danh mục,Thương hiệu,Giá (VND),Trạng thái\r\n'))
  assert.ok(csv.includes("p1,'=SUM(A1),sum,Loa,JBL,1000,Đang bán\r\n"))
  assert.ok(csv.includes('p2,Amply,amply,Amply,Denon,0,Tạm ẩn'))
})

test('TC-MOB-5: quote builder totals clamping, Zalo text formatter, and navigation/breadcrumb', () => {
  assert.deepEqual(
    computeQuoteTotals(
      [{ unitPrice: 18_500_000, quantity: 2 }, { unitPrice: 11_900_000, quantity: 1 }],
      { mode: 'vnd', value: 900_000 },
    ),
    { subtotal: 48_900_000, discountAmount: 900_000, total: 48_000_000 },
  )
  assert.deepEqual(
    computeQuoteTotals([{ unitPrice: 10_000_000, quantity: 1 }], { mode: 'percent', value: 15 }),
    { subtotal: 10_000_000, discountAmount: 1_500_000, total: 8_500_000 },
  )
  assert.deepEqual(
    computeQuoteTotals([{ unitPrice: 10_000_000, quantity: 1 }], { mode: 'percent', value: 150 }),
    { subtotal: 10_000_000, discountAmount: 10_000_000, total: 0 },
  )
  assert.deepEqual(
    computeQuoteTotals([{ unitPrice: 10_000_000, quantity: 1 }], { mode: 'vnd', value: 99_000_000 }),
    { subtotal: 10_000_000, discountAmount: 10_000_000, total: 0 },
  )
  const messy = computeQuoteTotals(
    [{ unitPrice: -100, quantity: Number.NaN }, { unitPrice: 1_000_000, quantity: 1 }],
    { mode: 'percent', value: 33.33 },
  )
  assert.ok(Number.isInteger(messy.subtotal) && Number.isInteger(messy.discountAmount) && Number.isInteger(messy.total))
  assert.equal(messy.total, messy.subtotal - messy.discountAmount)
  assert.deepEqual(computeQuoteTotals([], { mode: 'vnd', value: 500_000 }), { subtotal: 0, discountAmount: 0, total: 0 })

  const zaloFull = formatQuoteZaloText({
    customerName: 'Anh Minh',
    roomNotes: 'Phòng khách 28m2',
    items: [
      { name: 'Loa JBL Studio 630', unitPrice: 18_500_000, quantity: 2 },
      { name: 'Dây loa cao cấp', unitPrice: 0, quantity: 1 },
    ],
    totals: { subtotal: 37_000_000, discountAmount: 1_000_000, total: 36_000_000 },
    siteUrl: 'https://tiendataudioquangngai.id.vn',
  })
  assert.ok(zaloFull.includes('Tiến Đạt Audio'))
  assert.ok(zaloFull.includes('Anh Minh'))
  assert.ok(zaloFull.includes('Phòng khách 28m2'))
  assert.ok(zaloFull.includes('Loa JBL Studio 630'))
  assert.ok(zaloFull.includes('Giá liên hệ'))
  assert.ok(zaloFull.includes('36.000.000'))
  assert.ok(zaloFull.includes('https://tiendataudioquangngai.id.vn'))

  const zaloMinimal = formatQuoteZaloText({
    items: [{ name: 'Loa JBL', unitPrice: 10_000_000, quantity: 1 }],
    totals: { subtotal: 10_000_000, discountAmount: 0, total: 10_000_000 },
  })
  assert.ok(!zaloMinimal.includes('Chiết khấu'))
  assert.ok(!zaloMinimal.includes('Khách hàng:'))
  assert.ok(!zaloMinimal.includes('Ghi chú phòng:'))

  assert.equal(resolveAdminBreadcrumb('/admin/quotes'), 'Báo giá nhanh')
  assert.equal(isAdminNavActive('/admin/quotes', '/admin/quotes', ['/admin', '/admin/quotes']), true)
  assert.equal(isAdminNavActive('/admin/quotes', '/admin', ['/admin', '/admin/quotes']), false)
})

test('TC-MOB-6: static security, print CSS scoping, and Soft Neutral contracts', () => {
  const checkedFiles = [
    'src/components/admin/AdminQuoteBuilder.tsx',
    'src/app/admin/quotes/page.tsx',
    'src/components/admin/AdminProductsManager.tsx',
    'src/components/admin/AdminPostEditor.tsx',
    'src/components/admin/SonicAdminShell.tsx',
    'src/app/admin/seo/dashboard/page.tsx',
  ]
  for (const rel of checkedFiles) {
    const content = readSource(rel)
    for (const forbidden of ['dark:', 'dangerouslySetInnerHTML', 'window.confirm', 'window.alert', 'window.prompt', 'role="tablist"']) {
      assert.ok(!content.includes(forbidden), `${rel} must not contain "${forbidden}"`)
    }
  }

  for (const rel of ['src/components/admin/AdminQuoteBuilder.tsx', 'src/app/admin/quotes/page.tsx']) {
    const content = readSource(rel)
    for (const darkToken of ['#0d0d0d', '#111111', '#151515', '#080808', 'border-white/10', 'text-[#858989]', 'text-[#707474]', 'text-[#606363]', 'text-[#e5e2e1]', 'text-[#d4af37]']) {
      assert.ok(!content.includes(darkToken), `${rel} must not contain legacy token "${darkToken}"`)
    }
  }

  const adminCss = readSource('src/app/admin/admin.css')
  assert.ok(adminCss.includes('@media print'), 'admin.css must contain @media print')
  const printIdx = adminCss.indexOf('@media print')
  const printTail = adminCss.slice(printIdx)
  assert.ok(!printTail.includes('@page'), 'admin.css @media print must not declare global @page')
  assert.ok(!printTail.includes(':root'), 'admin.css @media print must not declare :root')
  assert.ok(!/^\s*(html|body|\*)\s*[,{]/m.test(printTail), 'admin.css @media print must not declare bare html/body/*')
  assert.ok(printTail.includes('.admin-ui-scope'), 'admin.css @media print must scope under .admin-ui-scope')

  const dashboard = readSource('src/app/admin/seo/dashboard/page.tsx')
  assert.ok(dashboard.includes("export const dynamic = 'force-dynamic'"))
  assert.ok(dashboard.includes('parseDashboardDays'))
  assert.ok(dashboard.includes('buildClarityRecordingsUrl'))
  assert.ok(dashboard.includes('rel="noopener noreferrer"'))

  const productsRoute = readSource('src/app/api/admin/products/route.ts')
  assert.ok(productsRoute.includes('validateProductUpdatePayload'))
  assert.ok(productsRoute.includes('resolveProductUpdateSlug'))
  assert.ok(productsRoute.includes('requireAdmin'))
})
