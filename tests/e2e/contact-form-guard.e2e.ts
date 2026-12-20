import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3199'
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function launchBrowser(): Promise<Browser> {
  if (existsSync(CHROME_PATH)) {
    return chromium.launch({ executablePath: CHROME_PATH })
  }
  return chromium.launch()
}

test('Contact form honeypot, keyboard a11y, and rate-limit E2E suite', async (t) => {
  const browser = await launchBrowser()
  t.after(async () => {
    await browser.close()
  })

  await t.test('TC-E2E-1: responsive layout (1280/390/320) and honeypot excluded from keyboard tab order', async () => {
    const viewports = [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 700 },
    ]
    for (const viewport of viewports) {
      const ctx = await browser.newContext({ viewport })
      const page = await ctx.newPage()
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const url = msg.location()?.url || ''
          // Ignore Google Maps embed's own CSP probe gen_204 returning 500 behind proxy
          if (url.startsWith('https://maps.googleapis.com/maps/api/mapsjs/gen_204')) return
          errors.push(`console.error (${url || 'page'}): ${msg.text()}`)
        }
      })
      try {
        await page.goto(`${BASE_URL}/contact`, { waitUntil: 'load' })
        await page.locator('#contact-name').waitFor({ state: 'visible' })
        const overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
        assert.equal(overflow, false, `Horizontal overflow at ${viewport.width}px`)
        assert.deepEqual(errors, [], `Runtime errors at ${viewport.width}px: ${errors.join('; ')}`)
      } finally {
        await ctx.close()
      }
    }

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    try {
      await page.goto(`${BASE_URL}/contact`, { waitUntil: 'load' })
      await page.locator('#contact-name').waitFor({ state: 'visible' })
      const attrs = await page.evaluate(`(() => {
        const el = document.querySelector('input[name="website"]');
        if (!el) return null;
        return {
          tabIndex: el.getAttribute('tabindex'),
          ariaHidden: el.getAttribute('aria-hidden'),
          autoComplete: el.getAttribute('autocomplete'),
        };
      })()`)
      assert.deepEqual(attrs, { tabIndex: '-1', ariaHidden: 'true', autoComplete: 'off' })

      await page.locator('#contact-name').focus()
      const visited: string[] = []
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press('Tab')
        const info = await page.evaluate(`(() => {
          const el = document.activeElement;
          return { tag: el ? el.tagName : '', name: el ? el.getAttribute('name') || '' : '', type: el ? el.getAttribute('type') || '' : '' };
        })()`) as { tag: string; name: string; type: string }
        visited.push(`${info.tag}:${info.name}:${info.type}`)
        assert.notEqual(info.name, 'website', 'Honeypot input must never receive keyboard focus via Tab')
        if (info.tag === 'BUTTON' && info.type === 'submit') break
      }
      assert.ok(visited.some((v) => v.includes('BUTTON::submit')), `Did not reach submit button via Tab: ${visited.join(', ')}`)
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-2: honeypot decoy returns 201 success UI while real user submit reaches DB gate (503)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    try {
      // 1. Bot filling honeypot
      await page.goto(`${BASE_URL}/contact`, { waitUntil: 'load' })
      await page.locator('#contact-name').waitFor({ state: 'visible' })
      await page.locator('#contact-name').fill('Bot User')
      await page.locator('#contact-phone').fill('0912345678')
      await page.locator('input[name="website"]').fill('https://spam.invalid', { force: true })

      const [decoyResponse] = await Promise.all([
        page.waitForResponse((res) => res.url().includes('/api/contact') && res.request().method() === 'POST'),
        page.getByRole('button', { name: 'Gửi yêu cầu tư vấn' }).click(),
      ])
      assert.equal(decoyResponse.status(), 201)
      const decoyJson = await decoyResponse.json() as { success: boolean; id: string }
      assert.equal(decoyJson.success, true)
      assert.match(decoyJson.id, /^[0-9a-f]{24}$/)
      await page.getByText('ĐÃ TIẾP NHẬN YÊU CẦU').waitFor({ state: 'visible' })

      // 2. Real human leaving honeypot blank (phone with spaces like placeholder)
      await page.goto(`${BASE_URL}/contact`, { waitUntil: 'load' })
      await page.locator('#contact-name').waitFor({ state: 'visible' })
      await page.locator('#contact-name').fill('Nguyễn Văn Test')
      await page.locator('#contact-phone').fill('0934 995 657')

      const [realResponse] = await Promise.all([
        page.waitForResponse((res) => res.url().includes('/api/contact') && res.request().method() === 'POST'),
        page.getByRole('button', { name: 'Gửi yêu cầu tư vấn' }).click(),
      ])
      const reqBody = JSON.parse(realResponse.request().postData() || '{}') as { website?: string }
      assert.equal(reqBody.website, '')
      assert.equal(realResponse.status(), 503)
      await page.getByText('Hệ thống liên hệ chưa kết nối MongoDB').waitFor({ state: 'visible' })
    } finally {
      await ctx.close()
    }
  })

  await t.test('TC-E2E-3: 6th rapid submission from same IP returns 429 with Retry-After', async () => {
    const ctx = await browser.newContext()
    try {
      const headers = {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.77',
      }
      const data = { name: 'Rate Test', phone: '0912345678', website: 'spam' }
      for (let i = 0; i < 5; i += 1) {
        const res = await ctx.request.post(`${BASE_URL}/api/contact`, { headers, data })
        assert.equal(res.status(), 201, `Expected 201 on request #${i + 1}`)
      }
      const sixth = await ctx.request.post(`${BASE_URL}/api/contact`, { headers, data })
      assert.equal(sixth.status(), 429)
      const retryAfter = Number(sixth.headers()['retry-after'])
      assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1, `Expected valid Retry-After header, got ${sixth.headers()['retry-after']}`)
    } finally {
      await ctx.close()
    }
  })
})
