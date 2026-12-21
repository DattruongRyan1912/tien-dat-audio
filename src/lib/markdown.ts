import GithubSlugger from 'github-slugger'

export interface MarkdownHeading {
  depth: 2 | 3
  text: string
  id: string
}

const FENCED_CODE_RE = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g
const INLINE_CODE_RE = /`[^`\n]+`/g

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
}

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
}

function readBalancedBraces(input: string, openIndex: number): { content: string; endIndex: number } | null {
  if (input[openIndex] !== '{') return null
  let depth = 0
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length) {
      i += 1
      continue
    }
    if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        return { content: input.slice(openIndex + 1, i), endIndex: i + 1 }
      }
    }
  }
  return null
}

function replaceLatexCommand(input: string, command: string, transform: (content: string) => string): string {
  const token = `\\${command}`
  let out = ''
  let i = 0
  while (i < input.length) {
    const idx = input.indexOf(token, i)
    if (idx === -1) {
      out += input.slice(i)
      break
    }
    const afterCmd = idx + token.length
    const nextChar = input[afterCmd]
    if (nextChar && /[A-Za-z]/.test(nextChar)) {
      out += input.slice(i, afterCmd)
      i = afterCmd
      continue
    }
    let braceStart = afterCmd
    while (braceStart < input.length && /\s/.test(input[braceStart])) braceStart += 1
    const group = readBalancedBraces(input, braceStart)
    if (!group) {
      out += input.slice(i, afterCmd)
      i = afterCmd
      continue
    }
    out += input.slice(i, idx) + transform(group.content)
    i = group.endIndex
  }
  return out
}

function replaceFrac(input: string): string {
  const token = '\\frac'
  let out = ''
  let i = 0
  while (i < input.length) {
    const idx = input.indexOf(token, i)
    if (idx === -1) {
      out += input.slice(i)
      break
    }
    let pos = idx + token.length
    while (pos < input.length && /\s/.test(input[pos])) pos += 1
    const numGroup = readBalancedBraces(input, pos)
    if (!numGroup) {
      out += input.slice(i, idx + token.length)
      i = idx + token.length
      continue
    }
    pos = numGroup.endIndex
    while (pos < input.length && /\s/.test(input[pos])) pos += 1
    const denGroup = readBalancedBraces(input, pos)
    if (!denGroup) {
      out += input.slice(i, idx + token.length)
      i = idx + token.length
      continue
    }
    const num = convertLatexExpression(numGroup.content)
    const den = convertLatexExpression(denGroup.content)
    const wrap = (part: string) => (/[\s+\-×/=]/.test(part) ? `(${part})` : part)
    out += input.slice(i, idx) + `${wrap(num)} / ${wrap(den)}`
    i = denGroup.endIndex
  }
  return out
}

function replaceScripts(input: string): string {
  let out = ''
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length) {
      out += input.slice(i, i + 2)
      i += 2
      continue
    }

    if (ch === '^') {
      if (input.startsWith('^\\circ', i)) {
        out += '°'
        i += '^\\circ'.length
        continue
      }
      if (input[i + 1] === '{') {
        const group = readBalancedBraces(input, i + 1)
        if (group) {
          const inner = convertLatexExpression(group.content)
          if (inner === '°' || group.content.trim() === '\\circ') {
            out += '°'
          } else if (inner.length > 0 && [...inner].every((c) => c in SUPERSCRIPT_MAP)) {
            out += [...inner].map((c) => SUPERSCRIPT_MAP[c]).join('')
          } else {
            out += `^${inner}`
          }
          i = group.endIndex
          continue
        }
      }
      const next = input[i + 1]
      if (next && next in SUPERSCRIPT_MAP) {
        out += SUPERSCRIPT_MAP[next]
        i += 2
        continue
      }
    }

    if (ch === '_') {
      if (input[i + 1] === '{') {
        const group = readBalancedBraces(input, i + 1)
        if (group) {
          const inner = convertLatexExpression(group.content)
          if (inner.length > 0 && [...inner].every((c) => c in SUBSCRIPT_MAP)) {
            out += [...inner].map((c) => SUBSCRIPT_MAP[c]).join('')
          } else if (inner) {
            const needsSpace = out.length > 0 && !/[\s([]$/.test(out)
            out += `${needsSpace ? ' ' : ''}${inner}`
          }
          i = group.endIndex
          continue
        }
      }
      const next = input[i + 1]
      if (next && /[A-Za-z0-9]/.test(next)) {
        if (next in SUBSCRIPT_MAP) {
          out += SUBSCRIPT_MAP[next]
        } else {
          const needsSpace = out.length > 0 && !/[\s([]$/.test(out)
          out += `${needsSpace ? ' ' : ''}${next}`
        }
        i += 2
        continue
      }
      // Drop stray underscores inside math expressions so react-markdown does not emit <em>
      out += ' '
      i += 1
      continue
    }

    out += ch
    i += 1
  }
  return out
}

function convertLatexExpression(raw: string): string {
  let text = raw.trim()
  if (!text) return ''

  // Repeatedly unwrap balanced-brace formatting commands & fractions until fixed point
  for (let pass = 0; pass < 6; pass += 1) {
    const prev = text
    text = replaceFrac(text)
    text = replaceLatexCommand(text, 'mathbf', (c) => convertLatexExpression(c))
    text = replaceLatexCommand(text, 'textbf', (c) => convertLatexExpression(c))
    text = replaceLatexCommand(text, 'text', (c) => c)
    text = replaceLatexCommand(text, 'mathrm', (c) => convertLatexExpression(c))
    text = replaceLatexCommand(text, 'mathit', (c) => convertLatexExpression(c))
    text = replaceScripts(text)
    if (text === prev) break
  }

  // Replace LaTeX math symbols & spacing commands
  text = text
    .replace(/\\longrightarrow\b/g, ' → ')
    .replace(/\\rightarrow\b/g, ' → ')
    .replace(/\\leftarrow\b/g, ' ← ')
    .replace(/\\leftrightarrow\b/g, ' ↔ ')
    .replace(/\\times\b/g, ' × ')
    .replace(/\\approx\b/g, ' ≈ ')
    .replace(/\\geq\b|\\ge\b/g, ' ≥ ')
    .replace(/\\leq\b|\\le\b/g, ' ≤ ')
    .replace(/\\neq\b|\\ne\b/g, ' ≠ ')
    .replace(/\\pm\b/g, ' ± ')
    .replace(/\\div\b/g, ' ÷ ')
    .replace(/\\Omega\b/g, 'Ω')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\mu\b/g, 'μ')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\circ\b/g, '°')
    .replace(/\\%/g, '%')
    .replace(/\\qquad\b|\\quad\b/g, ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/_/g, ' ')

  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+([,.;:%°])/g, '$1')
    .trim()
}

function normalizeInlineMathLine(line: string): string {
  let out = ''
  let i = 0

  while (i < line.length) {
    const ch = line[i]
    if (ch !== '$' || (i > 0 && line[i - 1] === '\\')) {
      out += ch
      i += 1
      continue
    }

    // Pandoc opening delimiter rule: opening $ cannot be followed by whitespace or another $
    const next = line[i + 1]
    if (!next || /\s/.test(next) || next === '$') {
      out += ch
      i += 1
      continue
    }

    // Search for valid Pandoc closing delimiter on the same line
    let closeIdx = -1
    for (let j = i + 1; j < line.length; j += 1) {
      if (line[j] === '\\' && j + 1 < line.length) {
        j += 1
        continue
      }
      if (line[j] === '$') {
        const beforeClose = line[j - 1]
        const afterClose = line[j + 1]
        const validClose =
          Boolean(beforeClose) &&
          !/\s/.test(beforeClose) &&
          (!afterClose || !/[0-9]/.test(afterClose))
        if (validClose) {
          closeIdx = j
          break
        }
        // Encountered a currency $ like "Từ $500 đến $1000" -> abort this opening $
        break
      }
    }

    if (closeIdx === -1) {
      out += ch
      i += 1
      continue
    }

    const inner = line.slice(i + 1, closeIdx)
    out += convertLatexExpression(inner)
    i = closeIdx + 1
  }

  return out
}

export function normalizeMarkdownMath(markdown: string): string {
  if (!markdown || !markdown.includes('$')) return markdown

  const placeholders: string[] = []
  const stash = (match: string) => {
    const token = `\u0000MD_CODE_${placeholders.length}\u0000`
    placeholders.push(match)
    return token
  }

  let working = markdown
    .replace(FENCED_CODE_RE, stash)
    .replace(INLINE_CODE_RE, stash)

  // Block math $$...$$ (supports multi-line)
  working = working.replace(/\$\$([\s\S]*?)\$\$/g, (_match, expr: string) => convertLatexExpression(expr))

  // Inline math $...$ (single-line, Pandoc currency-safe boundaries)
  working = working
    .split('\n')
    .map((line) => (line.includes('$') ? normalizeInlineMathLine(line) : line))
    .join('\n')

  return working.replace(/\u0000MD_CODE_(\d+)\u0000/g, (_match, index: string) => placeholders[Number(index)] ?? '')
}

const BARE_LATEX_BRACE_RE = /\\(?:frac|sqrt|text|mathrm|mathbf|textbf|mathit|mathbb|mathcal|overline|underline)\s*[\[{]/g
const BARE_LATEX_SYMBOL_RE = /\\(?:times|div|cdot|pm|mp|approx|equiv|neq|leq|geq|le|ge|rightarrow|leftarrow|Rightarrow|Omega|omega|alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|phi|infty)(?![A-Za-z])/g

function findInlineMathClosingDollar(line: string, openIdx: number): number {
  const next = line[openIdx + 1]
  if (!next || /\s/.test(next) || next === '$') return -1
  for (let j = openIdx + 1; j < line.length; j += 1) {
    if (line[j] === '\\' && j + 1 < line.length) {
      j += 1
      continue
    }
    if (line[j] === '$') {
      const beforeClose = line[j - 1]
      const afterClose = line[j + 1]
      const validClose =
        Boolean(beforeClose) &&
        !/\s/.test(beforeClose) &&
        (!afterClose || !/[0-9]/.test(afterClose))
      return validClose ? j : -1
    }
  }
  return -1
}

export function detectRawLatex(markdown: string): string[] {
  if (!markdown) return []

  const withoutCode = markdown
    .replace(FENCED_CODE_RE, '$1 ')
    .replace(INLINE_CODE_RE, ' ')

  const findings: string[] = []

  const withoutBlocks = withoutCode.replace(/\$\$([\s\S]+?)\$\$/g, (match) => {
    findings.push(match.trim())
    return ' '
  })

  const remainingLines = withoutBlocks.split('\n').map((line) => {
    if (!line.includes('$')) return line
    let out = ''
    let i = 0
    while (i < line.length) {
      const ch = line[i]
      if (ch !== '$' || (i > 0 && line[i - 1] === '\\')) {
        out += ch
        i += 1
        continue
      }
      const closeIdx = findInlineMathClosingDollar(line, i)
      if (closeIdx === -1) {
        out += ch
        i += 1
        continue
      }
      findings.push(line.slice(i, closeIdx + 1))
      out += ' '
      i = closeIdx + 1
    }
    return out
  })

  const nonMathText = remainingLines.join('\n')
  const braceMatches = nonMathText.match(BARE_LATEX_BRACE_RE) ?? []
  const symbolMatches = nonMathText.match(BARE_LATEX_SYMBOL_RE) ?? []
  findings.push(...braceMatches, ...symbolMatches)

  return findings
}

export function extractMarkdownHeadings(markdown: string): MarkdownHeading[] {
  const slugger = new GithubSlugger()
  const withoutFences = markdown.replace(FENCED_CODE_RE, '$1')
  const normalized = normalizeMarkdownMath(withoutFences)
  return normalized.split('\n').flatMap((line) => {
    const match = /^(#{2,3})\s+(.+?)\s*$/.exec(line)
    if (!match) return []
    const text = match[2].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '').trim()
    return text ? [{ depth: match[1].length as 2 | 3, text, id: slugger.slug(text) }] : []
  })
}
