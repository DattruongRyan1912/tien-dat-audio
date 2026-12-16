import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isAllowedAnalyticsOrigin } from '../src/lib/analytics-origin'
import { POST } from '../src/app/api/analytics/events/route'

const PROD_SITE_URL = 'https://tiendataudioquangngai.id.vn'

function makeRequest(url: string, headers: Record<string, string>, body?: unknown) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

test('TC-ORG-1: allows production Nginx proxy, proxy with X-Forwarded-Host, direct localhost, loopback, and absent Origin', () => {
  // Production Nginx proxy (Host: tiendataudioquangngai.id.vn, upstream 127.0.0.1:3000)
  const nginxProd = makeRequest('http://127.0.0.1:3000/api/analytics/events', {
    origin: PROD_SITE_URL,
    host: 'tiendataudioquangngai.id.vn',
    'x-forwarded-proto': 'https',
  })
  assert.equal(isAllowedAnalyticsOrigin(nginxProd, PROD_SITE_URL), true)

  // Reverse proxy forwarding X-Forwarded-Host matching trusted configured site
  const forwardedProxy = makeRequest('http://127.0.0.1:3000/api/analytics/events', {
    origin: PROD_SITE_URL,
    host: '127.0.0.1:3000',
    'x-forwarded-host': 'tiendataudioquangngai.id.vn',
    'x-forwarded-proto': 'https',
  })
  assert.equal(isAllowedAnalyticsOrigin(forwardedProxy, PROD_SITE_URL), true)

  // Direct local dev
  const directLocal = makeRequest('http://localhost:3199/api/analytics/events', {
    origin: 'http://localhost:3199',
    host: 'localhost:3199',
  })
  assert.equal(isAllowedAnalyticsOrigin(directLocal, PROD_SITE_URL), true)

  // Loopback equivalence (localhost <-> 127.0.0.1 on same port, no public proxy headers)
  const loopbackEquiv = makeRequest('http://localhost:3199/api/analytics/events', {
    origin: 'http://127.0.0.1:3199',
    host: '127.0.0.1:3199',
  })
  assert.equal(isAllowedAnalyticsOrigin(loopbackEquiv, PROD_SITE_URL), true)

  // Missing Origin header
  const noOrigin = makeRequest('http://127.0.0.1:3000/api/analytics/events', {
    host: 'tiendataudioquangngai.id.vn',
  })
  assert.equal(isAllowedAnalyticsOrigin(noOrigin, PROD_SITE_URL), true)
})

test('TC-ORG-2: rejects cross-origin, spoofed Host/X-Forwarded-Host, lookalikes, HTTP downgrade, local-to-prod CSRF, and port mismatch', () => {
  const cases: Array<{ name: string; req: Request }> = [
    {
      name: 'standard cross-origin',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'https://evil.example',
        host: 'tiendataudioquangngai.id.vn',
      }),
    },
    {
      name: 'spoofed X-Forwarded-Host',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'https://evil.example',
        host: 'tiendataudioquangngai.id.vn',
        'x-forwarded-host': 'evil.example',
      }),
    },
    {
      name: 'spoofed both Host and X-Forwarded-Host',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'https://evil.example',
        host: 'evil.example',
        'x-forwarded-host': 'evil.example',
      }),
    },
    {
      name: 'lookalike suffix domain',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'https://tiendataudioquangngai.id.vn.evil.com',
        host: 'tiendataudioquangngai.id.vn',
      }),
    },
    {
      name: 'userinfo bypass attempt',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'https://evil.com@tiendataudioquangngai.id.vn',
        host: 'tiendataudioquangngai.id.vn',
      }),
    },
    {
      name: 'HTTP downgrade against HTTPS site',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'http://tiendataudioquangngai.id.vn',
        host: 'tiendataudioquangngai.id.vn',
        'x-forwarded-proto': 'https',
      }),
    },
    {
      name: 'localhost-to-production CSRF via public proxy headers',
      req: makeRequest('http://127.0.0.1:3000/api/analytics/events', {
        origin: 'http://127.0.0.1:3000',
        host: 'tiendataudioquangngai.id.vn',
        'x-forwarded-proto': 'https',
      }),
    },
    {
      name: 'local port mismatch',
      req: makeRequest('http://localhost:3199/api/analytics/events', {
        origin: 'http://localhost:9999',
        host: 'localhost:3199',
      }),
    },
  ]

  for (const { name, req } of cases) {
    assert.equal(isAllowedAnalyticsOrigin(req, PROD_SITE_URL), false, `Expected reject for: ${name}`)
  }
})

test('TC-ORG-3: malformed/empty/null origins fail closed without throwing and POST route enforces 403/202', async () => {
  const malformedOrigins = [
    'not-a-url',
    'null',
    '',
    'javascript:alert(1)',
    'https://tiendataudioquangngai.id.vn/extra-path',
  ]

  for (const origin of malformedOrigins) {
    const req = makeRequest('http://127.0.0.1:3000/api/analytics/events', {
      origin,
      host: 'tiendataudioquangngai.id.vn',
    })
    assert.equal(isAllowedAnalyticsOrigin(req, PROD_SITE_URL), false, `Expected fail-closed false for origin=${JSON.stringify(origin)}`)
  }

  // POST route with malformed Origin -> 403
  const malformedRes = await POST(
    makeRequest(
      'http://127.0.0.1:3000/api/analytics/events',
      { origin: 'not-a-url', host: 'tiendataudioquangngai.id.vn' },
      { type: 'zalo_click', sessionId: 'sess-1', path: '/kien-thuc/test', postId: 'post-1' },
    ),
  )
  assert.equal(malformedRes.status, 403)
  assert.deepEqual(await malformedRes.json(), { accepted: false })

  // POST route with spoofed X-Forwarded-Host -> 403
  const spoofedRes = await POST(
    makeRequest(
      'http://127.0.0.1:3000/api/analytics/events',
      { origin: 'https://evil.example', host: 'tiendataudioquangngai.id.vn', 'x-forwarded-host': 'evil.example' },
      { type: 'zalo_click', sessionId: 'sess-1', path: '/kien-thuc/test', postId: 'post-1' },
    ),
  )
  assert.equal(spoofedRes.status, 403)
  assert.deepEqual(await spoofedRes.json(), { accepted: false })

  // POST route with valid production Nginx proxy headers -> 202
  const prevMongo = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const validRes = await POST(
      makeRequest(
        'http://127.0.0.1:3000/api/analytics/events',
        { origin: PROD_SITE_URL, host: 'tiendataudioquangngai.id.vn', 'x-forwarded-proto': 'https' },
        { type: 'zalo_click', sessionId: 'sess-1', path: '/kien-thuc/test', postId: 'post-1' },
      ),
    )
    assert.equal(validRes.status, 202)
    const json = await validRes.json() as { accepted: boolean }
    assert.equal(json.accepted, true)
  } finally {
    if (prevMongo === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevMongo
  }
})
