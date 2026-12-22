import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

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

const GROUP_1_FULL_BLEED_WHITE = [
  'src/app/products/page.tsx',
  'src/app/combos/page.tsx',
  'src/app/combos/[slug]/page.tsx',
  'src/app/kien-thuc/page.tsx',
  'src/app/san-pham/[slug]/page.tsx',
]

const GROUP_2_SLATE_BREADCRUMB = [
  'src/app/contact/page.tsx',
  'src/app/khu-vuc/[slug]/page.tsx',
  'src/app/tim-kiem/page.tsx',
  'src/app/faq/page.tsx',
  'src/app/brands/page.tsx',
  'src/app/about/page.tsx',
  'src/app/chon-cua-hang-am-thanh-uy-tin-quang-ngai/page.tsx',
  'src/app/loa-quang-ngai/page.tsx',
  'src/app/thuong-hieu/[slug]/page.tsx',
  'src/app/bai-viet/page.tsx',
  'src/app/bai-viet/[slug]/page.tsx',
  'src/components/content/PublicArticle.tsx',
]

test('TC-MVU-1: viewport-fit cover, single-fetch quick actions, header collapse, and footer safe-area', () => {
  const layout = readSource('src/app/layout.tsx')
  assert.match(layout, /viewportFit:\s*'cover'/)

  const conditional = readSource('src/components/ConditionalLayout.tsx')
  const adminIdx = conditional.indexOf('if (isAdminRoute)')
  const quickIdx = conditional.indexOf('<PublicQuickActions')
  assert.ok(adminIdx !== -1 && quickIdx > adminIdx, 'PublicQuickActions must only mount after admin guard')
  assert.doesNotMatch(conditional, /<FloatingContact/)

  const quickActions = readSource('src/components/sonic/PublicQuickActions.tsx')
  assert.equal((quickActions.match(/\/api\/assistant\/session/g) || []).length, 1)

  const bottomBar = readSource('src/components/sonic/MobileBottomBar.tsx')
  assert.doesNotMatch(bottomBar, /\/api\/assistant\/session/)
  assert.match(bottomBar, /data-testid="mobile-bottom-bar"/)
  assert.match(bottomBar, /\bmd:hidden\b/)
  assert.match(bottomBar, /env\(safe-area-inset-bottom\)/)
  assert.match(bottomBar, /min-h-\[52px\]/)
  assert.match(bottomBar, /grid-cols-3/)
  assert.match(bottomBar, /grid-cols-2/)
  assert.match(bottomBar, /data-analytics-event="phone_click"/)
  assert.match(bottomBar, /data-analytics-event="zalo_click"/)

  const floating = readSource('src/components/sonic/FloatingContact.tsx')
  assert.match(floating, /\bhidden\b/)
  assert.match(floating, /\bmd:flex\b/)

  const header = readSource('src/components/sonic/SonicHeader.tsx')
  assert.match(header, /hidden sm:block/)
  assert.match(header, /Mở tìm kiếm/)
  assert.match(header, /Đóng tìm kiếm/)
  assert.match(header, /aria-expanded/)
  assert.match(header, /aria-controls="mobile-header-search"/)
  assert.match(header, /text-base/)
  const mobileMenuSection = header.slice(header.indexOf('mobileMenuOpen &&'))
  assert.match(mobileMenuSection, /264 Phan Đình Phùng/)

  const footer = readSource('src/components/sonic/SonicFooter.tsx')
  assert.match(footer, /env\(safe-area-inset-bottom\)/)
  assert.match(footer, /md:pb-0/)
})

test('TC-MVU-2: 17 public pages drop legacy pt-24/28/32/36 and /loa-quang-ngai stacks room guide on mobile', () => {
  for (const file of [...GROUP_1_FULL_BLEED_WHITE, ...GROUP_2_SLATE_BREADCRUMB]) {
    const src = readSource(file)
    assert.doesNotMatch(src, /\bpt-(24|28|32|36)\b/, `${file} still has legacy fixed-header top padding`)
  }

  for (const file of GROUP_1_FULL_BLEED_WHITE) {
    const src = readSource(file)
    assert.match(src, /<div className="bg-\[#f8fafc\]">/, `${file} outer wrapper should sit flush under sticky header`)
  }

  for (const file of GROUP_2_SLATE_BREADCRUMB) {
    const src = readSource(file)
    assert.match(src, /\bpt-5\b/, `${file} should use pt-5 on mobile`)
    assert.match(src, /\bmd:pt-8\b/, `${file} should use md:pt-8 on desktop`)
  }

  const searchSrc = readSource('src/app/tim-kiem/page.tsx')
  assert.equal((searchSrc.match(/pt-5 pb-20 md:pt-8/g) || []).length, 2, 'Both /tim-kiem branches must use pt-5 pb-20 md:pt-8')

  const landing = readSource('src/app/loa-quang-ngai/page.tsx')
  assert.match(landing, /data-testid="room-guide-cards"[^>]*md:hidden/)
  assert.match(landing, /data-testid="room-guide-table"[^>]*hidden[^>]*md:block/)
  assert.doesNotMatch(landing, /bg-white p-8 shadow-sm/)
  assert.match(landing, /p-4 sm:p-6/)

  const article = readSource('src/components/content/PublicArticle.tsx')
  assert.doesNotMatch(article, /#d32f2f/)
  assert.match(article, /#b71c1c/)
  assert.match(article, /#0052cc/)
  assert.match(article, /rel="nofollow"/)
  assert.match(article, /grid-cols-1/)
})

test('TC-MVU-3: WCAG AA contrast, Label-in-Name, zero framer-motion, and desktop-only assistant triggers', () => {
  assert.ok(contrastRatio('#b71c1c', '#ffffff') >= 4.5)
  assert.ok(contrastRatio('#0052cc', '#ffffff') >= 4.5)
  assert.ok(contrastRatio('#0f172a', '#ffffff') >= 4.5)
  assert.ok(contrastRatio('#b71c1c', '#fef2f2') >= 4.5)

  const bottomBar = readSource('src/components/sonic/MobileBottomBar.tsx')
  assert.doesNotMatch(bottomBar, /text-\[#d32f2f\]/)
  assert.doesNotMatch(bottomBar, /text-\[#0068ff\]/)
  assert.match(bottomBar, /aria-label=\{`Gọi /)
  assert.match(bottomBar, /aria-label="Zalo tư vấn nhanh"/)
  assert.match(bottomBar, /Hỏi AI/)

  for (const file of [
    'src/components/sonic/PublicQuickActions.tsx',
    'src/components/sonic/MobileBottomBar.tsx',
    'src/components/sonic/FloatingContact.tsx',
    'src/modules/assistant/presentation/AssistantWidgetGate.tsx',
  ]) {
    assert.doesNotMatch(readSource(file), /framer-motion/, `${file} must not import framer-motion`)
  }

  const gate = readSource('src/modules/assistant/presentation/AssistantWidgetGate.tsx')
  assert.match(gate, /hidden md:block/)
  assert.match(gate, /enabled/)

  const widget = readSource('src/modules/assistant/presentation/AssistantWidget.tsx')
  assert.match(widget, /hidden md:flex/)
  assert.match(widget, /onOpenChange/)
  assert.match(widget, /100dvh/)
})
