import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const readSource = (relativePath: string) =>
  readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8')

test('globals.css and layout.tsx do not mask overflow with overflow-x hidden on html or body', async () => {
  const [css, layout] = await Promise.all([
    readSource('src/app/globals.css'),
    readSource('src/app/layout.tsx'),
  ])

  assert.doesNotMatch(css, /(?:html|body)\s*\{[^}]*overflow-x\s*:\s*hidden/i)
  assert.doesNotMatch(layout, /<(?:html|body)[^>]*overflow-x-hidden/)
})

test('ToastContainer uses responsive mobile bounds and pointer-events-none without blocking clicks', async () => {
  const toastSource = await readSource('src/components/ui/toast.tsx')

  assert.match(toastSource, /data-testid="toast-container"/)
  assert.match(toastSource, /pointer-events-none/)
  assert.match(toastSource, /left-4/)
  assert.match(toastSource, /right-4/)
  assert.match(toastSource, /sm:left-auto/)
  assert.match(toastSource, /sm:w-96/)
  assert.doesNotMatch(toastSource, /className="[^"]*(?<!sm:)w-96[^"]*"/)
  assert.match(toastSource, /pointer-events-auto/)
})

test('SonicHeader allows logo truncation and collapses hotline label on narrow mobile viewports', async () => {
  const headerSource = await readSource('src/components/sonic/SonicHeader.tsx')

  assert.doesNotMatch(headerSource, /<Link href="\/"[^>]*shrink-0/)
  assert.match(headerSource, /<Link href="\/"[^>]*min-w-0/)
  assert.match(headerSource, /<div className="min-w-0">/)
  assert.match(headerSource, /truncate[^>]*>[\s\S]*Tiến Đạt Audio/)
  assert.match(headerSource, /<div className="flex shrink-0 items-center/)
  assert.match(headerSource, /href="tel:0934995657"[^>]*aria-label="[^"]*0934/)
  assert.match(headerSource, /className="hidden [^"]*sm:block"/)
})

test('HomePage hero grid locks mobile column tracks and prevents badge or price row overflow', async () => {
  const homeSource = await readSource('src/app/page.tsx')

  assert.match(homeSource, /grid grid-cols-1 items-center gap-8 lg:grid-cols-12/)
  assert.match(homeSource, /className="min-w-0 lg:col-span-7"/)
  assert.match(homeSource, /className="min-w-0 lg:col-span-5"/)
  assert.match(homeSource, /className="mt-8 grid grid-cols-2 gap-2\.5 sm:grid-cols-4 sm:gap-3"/)
  const badgeCards = homeSource.match(/flex min-w-0 items-center gap-2 rounded-lg/g) ?? []
  assert.equal(badgeCards.length, 4)
  assert.match(homeSource, /className="mt-2\.5 flex flex-wrap items-baseline/)
})
