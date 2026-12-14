import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const readSource = (relativePath: string) =>
  readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8')

function srgbToLinear(channel: number) {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(hex: string) {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function contrastRatio(hexFg: string, hexBg: string) {
  const l1 = relativeLuminance(hexFg)
  const l2 = relativeLuminance(hexBg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

test('TC1: toast and FloatingContact remove framer-motion and use composited CSS animations', async () => {
  const [toastSource, floatingSource, cssSource] = await Promise.all([
    readSource('src/components/ui/toast.tsx'),
    readSource('src/components/sonic/FloatingContact.tsx'),
    readSource('src/app/globals.css'),
  ])

  for (const src of [toastSource, floatingSource]) {
    assert.doesNotMatch(src, /from ['"]framer-motion['"]/)
    assert.doesNotMatch(src, /<motion\./)
    assert.doesNotMatch(src, /AnimatePresence/)
  }

  assert.doesNotMatch(floatingSource, /sonic-motion/)
  assert.match(floatingSource, /aria-expanded=\{open\}/)
  assert.match(floatingSource, /aria-controls="quick-contact-options"/)
  assert.match(floatingSource, /id="quick-contact-options"/)
  assert.match(floatingSource, /role="group"/)
  assert.match(floatingSource, /data-analytics-event="phone_click"/)
  assert.match(floatingSource, /data-analytics-event="zalo_click"/)
  assert.match(floatingSource, /sonic-quick-contact-panel/)

  assert.match(toastSource, /data-testid="toast-container"/)
  assert.match(toastSource, /aria-live="polite"/)
  assert.match(toastSource, /pointer-events-none/)
  assert.match(toastSource, /pointer-events-auto/)
  assert.match(toastSource, /type="button"/)
  assert.match(toastSource, /aria-label="Đóng thông báo"/)
  assert.match(toastSource, /sonic-toast-progress/)
  assert.doesNotMatch(toastSource, /width:\s*'0%'/)

  assert.match(cssSource, /@keyframes sonic-toast-in/)
  assert.match(cssSource, /@keyframes sonic-toast-progress[\s\S]*scaleX\(1\)[\s\S]*scaleX\(0\)/)
  assert.match(cssSource, /@keyframes sonic-panel-in/)
  assert.match(cssSource, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.sonic-toast-enter[\s\S]*\.sonic-quick-contact-panel/)
})

test('TC2: header, product cards, and footer meet WCAG 2.1 AA >= 4.5:1 color contrast', async () => {
  const [headerSource, cardSource, footerSource] = await Promise.all([
    readSource('src/components/sonic/SonicHeader.tsx'),
    readSource('src/components/sonic/SonicProductCard.tsx'),
    readSource('src/components/sonic/SonicFooter.tsx'),
  ])

  assert.match(headerSource, /bg-\[#ffebee\][\s\S]*text-\[#b71c1c\]/)
  assert.match(headerSource, /\?\s*'bg-\[#ffebee\] text-\[#b71c1c\]'/)
  assert.doesNotMatch(headerSource, /bg-\[#ffebee\] text-\[#d32f2f\]/)
  assert.doesNotMatch(headerSource, /hover:bg-\[#ffebee\] hover:text-\[#d32f2f\]/)
  assert.ok(contrastRatio('#b71c1c', '#ffebee') >= 4.5)

  assert.match(cardSource, /bg-\[#0369a1\][\s\S]*TUYỂN CHỌN/)
  assert.doesNotMatch(cardSource, /bg-\[#0284c7\]/)
  assert.ok(contrastRatio('#ffffff', '#0369a1') >= 4.5)

  assert.match(cardSource, /bg-\[#047857\][\s\S]*CHÍNH HÃNG 100%/)
  assert.doesNotMatch(cardSource, /bg-emerald-600/)
  assert.ok(contrastRatio('#ffffff', '#047857') >= 4.5)

  assert.match(cardSource, /bg-\[#d32f2f\][\s\S]*BÁN CHẠY #1/)
  assert.ok(contrastRatio('#ffffff', '#d32f2f') >= 4.5)

  assert.match(footerSource, /mt-12[^"]*text-slate-400/)
  assert.doesNotMatch(footerSource, /mt-12[^"]*text-slate-500/)
  assert.match(footerSource, /href="\/faq"[^>]*hover:text-white/)
  assert.match(footerSource, /href="\/contact"[^>]*hover:text-white/)
  assert.ok(contrastRatio('#94a3b8', '#0f172a') >= 4.5)
})

test('TC3: product card links use WCAG 2.5.3 Label-in-Name aria-labels and toast cleans up timers', async () => {
  const [cardSource, toastSource] = await Promise.all([
    readSource('src/components/sonic/SonicProductCard.tsx'),
    readSource('src/components/ui/toast.tsx'),
  ])

  assert.match(cardSource, /const productLabel = product\.name\.trim\(\) \|\| product\.slug/)
  assert.match(cardSource, /aria-label=\{`Xem chi tiết \$\{productLabel\}`\}/)
  assert.match(cardSource, /aria-label=\{`Nhận báo giá \$\{productLabel\} qua Zalo`\}/)

  assert.match(toastSource, /toast\.duration\s*&&\s*toast\.duration\s*>\s*0\s*\?\s*toast\.duration\s*:\s*5000/)
  assert.match(toastSource, /clearTimeout/)
  assert.match(toastSource, /useEffect/)
})
