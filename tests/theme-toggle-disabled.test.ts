import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const ROOT = process.cwd()

function readProjectFile(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), 'utf8')
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry)
    const stats = statSync(fullPath)
    if (stats.isDirectory()) {
      results.push(...collectSourceFiles(fullPath))
      continue
    }
    if (/\.(ts|tsx)$/.test(entry)) {
      results.push(fullPath)
    }
  }
  return results
}

test('TC-TTD-1a: SonicHeader does not import or render ThemeToggle while preserving hotline, search, and mobile menu', () => {
  const headerSource = readProjectFile('src/components/sonic/SonicHeader.tsx')

  assert.doesNotMatch(headerSource, /\bThemeToggle\b/)
  assert.doesNotMatch(headerSource, /components\/ui\/ThemeToggle/)
  assert.doesNotMatch(headerSource, /Chuyển sang giao diện/)
  assert.doesNotMatch(headerSource, /toggleMode/)
  assert.match(headerSource, /aria-label="Gọi tư vấn báo giá 0934 995 657"/)
  assert.match(headerSource, /aria-label=\{mobileMenuOpen \? 'Đóng menu' : 'Mở menu'\}/)
})

test('TC-TTD-1b: Admin theme info page documents light-mode default without claiming a header switcher exists', () => {
  const adminThemeSource = readProjectFile('src/app/admin/theme/page.tsx')

  assert.doesNotMatch(adminThemeSource, /ThemeToggle/)
  assert.doesNotMatch(adminThemeSource, /hỗ trợ chuyển đổi sáng\/tối trực tiếp ở thanh điều hướng/)
  assert.match(adminThemeSource, /giao diện sáng/)
})

test('TC-TTD-2a: Zero files under src/ import or render ThemeToggle while ThemeToggle.tsx remains preserved for rollback', () => {
  const togglePath = path.join(ROOT, 'src/components/ui/ThemeToggle.tsx')
  assert.equal(existsSync(togglePath), true, 'src/components/ui/ThemeToggle.tsx must remain for rollback')

  const srcFiles = collectSourceFiles(path.join(ROOT, 'src'))
  const offenders: string[] = []

  for (const filePath of srcFiles) {
    if (path.resolve(filePath) === path.resolve(togglePath)) continue
    const content = readFileSync(filePath, 'utf8')
    if (/\bThemeToggle\b/.test(content) || /components\/ui\/ThemeToggle/.test(content)) {
      offenders.push(path.relative(ROOT, filePath))
    }
  }

  assert.deepEqual(offenders, [])
})

test('TC-TTD-2b: Light-mode bootstrap and shared storage contract remain intact for existing admin/performance tests', () => {
  const layoutSource = readProjectFile('src/app/layout.tsx')
  const themeStorageSource = readProjectFile('src/lib/theme-storage.ts')

  assert.match(layoutSource, /data-theme="light"/)
  assert.match(layoutSource, /<ThemeProvider initialMode="light">/)
  assert.match(layoutSource, /stored==='system'\?preferred:'light'/)
  assert.match(themeStorageSource, /THEME_STORAGE_KEY = 'sonic_theme_mode_v2'/)
})
