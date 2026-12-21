import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  countDuplicateLeadPhones,
  filterAdminLeads,
  isAdminNavActive,
  resolveAdminBreadcrumb,
  sanitizeContactPhone,
} from '@/lib/admin-ui-helpers'

const NAV_HREFS = [
  '/admin',
  '/admin/contacts',
  '/admin/products',
  '/admin/categories',
  '/admin/brands',
  '/admin/posts',
  '/admin/social-posts',
  '/admin/seo/dashboard',
  '/admin/seo/strategy',
  '/admin/seo',
  '/admin/assistant',
  '/admin/settings',
]

function collectFiles(dir: string, exts: string[]): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      results.push(...collectFiles(full, exts))
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      results.push(full)
    }
  }
  return results
}

function readSource(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('TC-SNA-1: pure admin UI helpers handle phones, duplicates, lead filtering, nav active state, and breadcrumbs', () => {
  const p1 = sanitizeContactPhone('0934.995.657')
  const p2 = sanitizeContactPhone('+84 934-995-657')
  assert.equal(p1.normalized, '0934995657')
  assert.equal(p2.normalized, '0934995657')
  assert.equal(p1.zaloHref, 'https://zalo.me/0934995657')
  assert.equal(p2.zaloHref, 'https://zalo.me/0934995657')
  assert.match(p1.telHref ?? '', /^tel:[0-9]{8,15}$/)
  assert.match(p2.telHref ?? '', /^tel:[0-9]{8,15}$/)

  const dupCounts = countDuplicateLeadPhones([
    { phone: '0934.995.657' },
    { phone: '+84 934 995 657' },
    { phone: '0911222333' },
  ])
  assert.equal(dupCounts.get('0934995657'), 2)
  assert.equal(dupCounts.get('0911222333'), 1)

  const sampleLeads = [
    {
      id: '1',
      name: 'Nguyễn Tuấn Hùng',
      phone: '0934.995.657',
      email: 'hung@example.com',
      interest: 'Dàn karaoke Quảng Ngãi',
      message: 'Cần lắp phòng 25m2',
      status: 'new',
    },
    {
      id: '2',
      name: 'Trần Văn Nam',
      phone: '0911222333',
      interest: 'Loa bookshelf',
      message: 'Nghe nhạc vàng',
      status: 'contacted',
    },
    {
      id: '3',
      name: 'Lê Minh',
      phone: '0905123456',
      interest: 'Amply đèn',
      message: 'Tư vấn tại quảng ngãi',
      status: 'new',
    },
  ]

  const filtered = filterAdminLeads(sampleLeads, { status: 'new', search: 'quảng ngãi' })
  assert.deepEqual(
    filtered.map((item) => item.id),
    ['1', '3'],
  )

  const byPhone = filterAdminLeads(sampleLeads, { status: 'all', search: '0934995657' })
  assert.deepEqual(
    byPhone.map((item) => item.id),
    ['1'],
  )

  assert.equal(isAdminNavActive('/admin', '/admin', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/seo/dashboard', '/admin/seo/dashboard', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/seo/dashboard', '/admin/seo', NAV_HREFS), false)
  assert.equal(isAdminNavActive('/admin/seo/dashboard', '/admin', NAV_HREFS), false)
  assert.equal(isAdminNavActive('/admin/seo/strategy', '/admin/seo/strategy', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/seo/strategy', '/admin/seo', NAV_HREFS), false)
  assert.equal(isAdminNavActive('/admin/seo/products', '/admin/seo', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/posts/123', '/admin/posts', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/social-posts/new', '/admin/social-posts', NAV_HREFS), true)

  assert.equal(resolveAdminBreadcrumb('/admin/seo/dashboard'), 'Dashboard chuyển đổi')
  assert.equal(resolveAdminBreadcrumb('/admin/posts/abc'), 'Chi tiết bài viết')
})

test('TC-SNA-2: pure helpers sanitize invalid/XSS phones, ignore invalid duplicates, and honor path segment boundaries', () => {
  for (const raw of ['', '   ', '12345', '0'.repeat(20), 'javascript:alert(1)', null, undefined]) {
    const out = sanitizeContactPhone(raw)
    assert.equal(out.normalized, '')
    assert.equal(out.telHref, null)
    assert.equal(out.zaloHref, null)
  }

  const invalidDuplicates = countDuplicateLeadPhones([
    { phone: '' },
    { phone: '' },
    { phone: '123' },
    { phone: '123' },
  ])
  assert.equal(invalidDuplicates.size, 0)

  assert.equal(isAdminNavActive('/admin/posts-archive', '/admin/posts', NAV_HREFS), false)
  assert.equal(isAdminNavActive('/admin/seo/dashboard/', '/admin/seo/dashboard', NAV_HREFS), true)
  assert.equal(isAdminNavActive('/admin/seo/dashboard/', '/admin/seo', NAV_HREFS), false)
})

test('TC-SNA-3: static design-system, CSS isolation, secret hygiene, and anti-pattern contracts', () => {
  const root = process.cwd()
  const adminFiles = [
    ...collectFiles(path.join(root, 'src/app/admin'), ['.ts', '.tsx']),
    ...collectFiles(path.join(root, 'src/components/admin'), ['.ts', '.tsx']),
  ]
  assert.ok(adminFiles.length >= 30, `Expected admin files to scan, found ${adminFiles.length}`)

  const forbiddenGlobalPatterns = [
    'window.confirm',
    'window.alert',
    'window.prompt',
    'Sparkles',
    'Wand',
    'animate-ping',
    'ThemeToggle',
  ]
  for (const absPath of adminFiles) {
    const content = readFileSync(absPath, 'utf8')
    const rel = path.relative(root, absPath)
    for (const pattern of forbiddenGlobalPatterns) {
      assert.ok(!content.includes(pattern), `${rel} must not contain "${pattern}"`)
    }
  }

  const touchedFiles = [
    'src/app/admin/layout.tsx',
    'src/components/admin/SonicAdminShell.tsx',
    'src/components/admin/AdminDialog.tsx',
    'src/components/admin/AdminToastProvider.tsx',
    'src/app/admin/login/page.tsx',
    'src/app/admin/page.tsx',
    'src/app/admin/seo/dashboard/page.tsx',
    'src/app/admin/settings/page.tsx',
    'src/components/admin/AdminBusinessProfileManager.tsx',
    'src/components/admin/AdminContactsManager.tsx',
    'src/components/admin/AdminProductsManager.tsx',
    'src/components/admin/AdminTaxonomyManager.tsx',
    'src/components/admin/AdminPostsManager.tsx',
    'src/components/admin/AdminSocialPostsManager.tsx',
    'src/components/admin/SEOVisibilityManager.tsx',
    'src/app/admin/seo/page.tsx',
    'src/components/admin/AdminPostEditor.tsx',
    'src/components/admin/AdminSocialPostEditor.tsx',
    'src/components/admin/assistant/AssistantGraphPanel.tsx',
    'src/components/admin/assistant/AssistantConversationsPanel.tsx',
    'src/components/admin/assistant/KnowledgeResourcePanel.tsx',
  ]
  for (const rel of touchedFiles) {
    const content = readSource(rel)
    assert.ok(!/\bdark:/.test(content), `${rel} must not contain Tailwind dark: variants`)
    assert.ok(!content.includes('dangerouslySetInnerHTML'), `${rel} must not use dangerouslySetInnerHTML`)
  }

  const coreSoftNeutralFiles = [
    'src/app/admin/layout.tsx',
    'src/components/admin/SonicAdminShell.tsx',
    'src/app/admin/login/page.tsx',
    'src/app/admin/page.tsx',
    'src/app/admin/seo/dashboard/page.tsx',
    'src/app/admin/settings/page.tsx',
    'src/components/admin/AdminBusinessProfileManager.tsx',
    'src/components/admin/AdminContactsManager.tsx',
    'src/components/admin/AdminProductsManager.tsx',
    'src/components/admin/AdminTaxonomyManager.tsx',
    'src/components/admin/AdminPostsManager.tsx',
    'src/components/admin/AdminSocialPostsManager.tsx',
    'src/components/admin/SEOVisibilityManager.tsx',
  ]
  const legacyDarkTokens = [
    '#0d0d0d',
    '#111111',
    '#151515',
    '#080808',
    'border-white/10',
    'text-[#858989]',
    'text-[#707474]',
    'text-[#606363]',
    'text-[#e5e2e1]',
    'text-[#d4af37]',
  ]
  for (const rel of coreSoftNeutralFiles) {
    const content = readSource(rel)
    for (const token of legacyDarkTokens) {
      assert.ok(!content.includes(token), `${rel} must not contain legacy dark token "${token}"`)
    }
  }

  const adminCss = readSource('src/app/admin/admin.css')
  for (const requiredToken of [
    '#f9fafb',
    '#ffffff',
    '#e5e7eb',
    '#6b7280',
    '#111827',
    '#4b5563',
    '#4f46e5',
    'color-scheme: light',
    '@layer components',
    '.admin-ui-scope',
  ]) {
    assert.ok(adminCss.includes(requiredToken), `src/app/admin/admin.css must include "${requiredToken}"`)
  }
  const cssWithoutComments = adminCss.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/(^|[\s{;])\:root\b/m.test(cssWithoutComments), 'admin.css must not declare global :root selectors')
  assert.ok(!/^\s*html\b/m.test(cssWithoutComments), 'admin.css must not declare bare html selectors')
  assert.ok(!/^\s*body\b/m.test(cssWithoutComments), 'admin.css must not declare bare body selectors')
  assert.ok(!/^\s*\*\s*[,{]/m.test(cssWithoutComments), 'admin.css must not declare bare * selectors')

  const settingsPage = readSource('src/app/admin/settings/page.tsx')
  for (const envAccess of [
    'process.env.ZALO_BOT_TOKEN',
    'process.env.ADMIN_PASSWORD_HASH',
    'process.env.MONGODB_URI',
    'process.env.SESSION_SECRET',
  ]) {
    assert.ok(!settingsPage.includes(envAccess), `settings/page.tsx must not read "${envAccess}"`)
  }

  const dialogSource = readSource('src/components/admin/AdminDialog.tsx')
  assert.ok(dialogSource.includes('aria-modal="true"'), 'AdminDialog must set aria-modal="true"')
  assert.ok(dialogSource.includes('Escape'), 'AdminDialog must handle Escape key')
  assert.ok(dialogSource.includes('Tab'), 'AdminDialog must trap Tab key')
  assert.ok(dialogSource.includes('focus()'), 'AdminDialog must manage and restore focus')

  const toastSource = readSource('src/components/admin/AdminToastProvider.tsx')
  assert.ok(toastSource.includes('aria-live="polite"'), 'AdminToastProvider must expose aria-live="polite"')
  assert.ok(toastSource.includes('clearTimeout'), 'AdminToastProvider must clear dismissal timers')
})
