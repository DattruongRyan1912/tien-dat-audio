import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import * as markdownLib from '../src/lib/markdown'

const { extractMarkdownHeadings } = markdownLib

function getNormalizeMarkdownMath() {
  const fn = (markdownLib as { normalizeMarkdownMath?: (md: string) => string }).normalizeMarkdownMath
  assert.equal(typeof fn, 'function', 'normalizeMarkdownMath must be exported from src/lib/markdown.ts')
  return fn!
}

function stripCodeRegions(markdown: string) {
  return markdown
    .replace(/(^|\n)(```|~~~)[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, '$1')
    .replace(/`[^`\n]+`/g, '')
}

test('markdown headings receive stable unique anchors', () => {
  const headings = extractMarkdownHeadings('## Chọn loa\n\n### Cùng một câu\n\n## Chọn loa')
  assert.equal(headings.length, 3)
  assert.equal(headings[0].id, 'chọn-loa')
  assert.equal(headings[1].id, 'cùng-một-câu')
  assert.equal(headings[2].id, 'chọn-loa-1')
})

test('TC-MD-1: normalizeMarkdownMath cleans inline and block LaTeX expressions from production corpus', () => {
  const normalizeMarkdownMath = getNormalizeMarkdownMath()
  const sample = [
    '| Phổ thông | **$12.000.000đ - 18.000.000đ$** | Phòng **$15\\text{m}^2 - 20\\text{m}^2$** |',
    'DAC chất lượng cao ($24\\text{bit}/192\\text{kHz}$) hoặc ($24\\text{-bit} / 48\\text{kHz}$).',
    'Chống hú $70\\% - 85\\%$ hoặc $70% - 85%$, hệ số $\\alpha < 0.05$, bật Vang $\\rightarrow$ mở Đẩy.',
    'Góc chúc $10^\\circ - 15^\\circ$ cho phòng $4\\text{m} \\times 16\\text{m}$.',
    '',
    '$$R_{\\text{tổng}} = \\frac{8 \\times 8}{8 + 8} = 4\\Omega$$',
    '',
    '$$\\mathbf{P_{\\text{đẩy (RMS)}} \\approx (1.5 \\text{ đến } 2.0) \\times P_{\\text{loa (RMS)}} \\quad (\\text{Tại cùng mức trở kháng danh định, thường là } 8\\Omega)}$$',
    '',
    '$$\\text{P}_{\\text{Cục đẩy (RMS)}} \\ge 1.5 \\times \\text{P}_{\\text{Loa (RMS)}}$$',
    '',
    '$$\\text{Smart TV} \\longrightarrow \\textbf{Cục đẩy (BẬT CUỐI CÙNG)}$$',
  ].join('\n')

  const result = normalizeMarkdownMath(sample)

  assert.doesNotMatch(result, /[$\\{}_]/, `Expected no raw LaTeX/underscore characters, got:\n${result}`)
  assert.ok(result.includes('12.000.000đ - 18.000.000đ'))
  assert.ok(result.includes('15m² - 20m²'))
  assert.ok(result.includes('24bit/192kHz'))
  assert.ok(result.includes('24-bit / 48kHz'))
  assert.ok(result.includes('70% - 85%'))
  assert.ok(result.includes('α < 0.05'))
  assert.ok(result.includes('→'))
  assert.ok(result.includes('10° - 15°'))
  assert.ok(result.includes('4m × 16m'))
  assert.ok(result.includes('R tổng = (8 × 8) / (8 + 8) = 4Ω'))
  assert.ok(result.includes('P đẩy (RMS) ≈ (1.5 đến 2.0) × P loa (RMS) (Tại cùng mức trở kháng danh định, thường là 8Ω)'))
  assert.ok(result.includes('P Cục đẩy (RMS) ≥ 1.5 × P Loa (RMS)'))
  assert.ok(result.includes('Smart TV → Cục đẩy (BẬT CUỐI CÙNG)'))
})

test('TC-MD-2: preserves fenced code, inline code, currency $, and normalizes headings cleanly', () => {
  const normalizeMarkdownMath = getNormalizeMarkdownMath()
  const markdown = [
    '## 4. Nguyên tắc phối ghép Trở kháng Ohm ($\\Omega$)',
    '',
    'Giá khoảng $500 một đôi. Từ $500 đến $1000 cho cấu hình nhập khẩu. Gói $50-$100 phụ kiện.',
    '',
    'Inline code `$15\\text{m}^2$` và `echo $PATH` phải giữ nguyên.',
    '',
    '```bash',
    '## heading-in-code',
    'echo $HOME $$\\alpha$$',
    '```',
  ].join('\n')

  const normalized = normalizeMarkdownMath(markdown)
  assert.ok(normalized.includes('Giá khoảng $500 một đôi.'))
  assert.ok(normalized.includes('Từ $500 đến $1000'))
  assert.ok(normalized.includes('Gói $50-$100'))
  assert.ok(normalized.includes('`$15\\text{m}^2$`'))
  assert.ok(normalized.includes('`echo $PATH`'))
  assert.ok(normalized.includes('echo $HOME $$\\alpha$$'))

  const headings = extractMarkdownHeadings(markdown)
  assert.equal(headings.length, 1, 'Headings inside fenced code blocks must be ignored')
  assert.equal(headings[0].text, '4. Nguyên tắc phối ghép Trở kháng Ohm (Ω)')
})

test('TC-MD-3: all 10 production editorial corpus markdown files have zero raw LaTeX after normalization', () => {
  const normalizeMarkdownMath = getNormalizeMarkdownMath()
  const dirs = ['data/editorial-seeds/batch-1', 'data/editorial-seeds/batch-2']
  const files = dirs.flatMap((dir) =>
    readdirSync(path.join(process.cwd(), dir))
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => path.join(dir, name)),
  )

  assert.equal(files.length, 10, `Expected exactly 10 corpus markdown files, found ${files.length}`)

  const rawLatexPattern = /\\text\{|\\mathbf|\\textbf|\\frac|\\Omega|\\alpha|\\rightarrow|\\longrightarrow|\\times|\\approx|\\ge|\\circ|\\quad|\\%|\$\$|\$[^$\n]+\$/g

  for (const relPath of files) {
    const raw = readFileSync(path.join(process.cwd(), relPath), 'utf8')
    const normalized = normalizeMarkdownMath(raw)
    const prose = stripCodeRegions(normalized)
    const leftovers = prose.match(rawLatexPattern) || []
    assert.deepEqual(leftovers, [], `${relPath} still contains raw LaTeX after normalization: ${leftovers.join(', ')}`)
  }
})
