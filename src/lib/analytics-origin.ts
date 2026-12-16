import { defaultSiteUrl } from '@/lib/seo'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function firstHeaderToken(value: string | null): string {
  if (!value) return ''
  return value.split(',')[0]?.trim().toLowerCase() || ''
}

function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase())
}

function parseStrictOrigin(rawOrigin: string): URL | null {
  const trimmed = rawOrigin.trim()
  if (!trimmed || trimmed === 'null') return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (parsed.username || parsed.password) return null
    if (parsed.pathname !== '/' || parsed.search || parsed.hash) return null
    if (trimmed.toLowerCase() !== parsed.origin.toLowerCase()) return null
    return parsed
  } catch {
    return null
  }
}

function effectivePort(url: URL): string {
  if (url.port) return url.port
  return url.protocol === 'https:' ? '443' : '80'
}

function parseHostHeader(hostValue: string): { hostname: string; port: string } | null {
  if (!hostValue) return null
  try {
    const parsed = new URL(`http://${hostValue}`)
    if (parsed.username || parsed.password || parsed.pathname !== '/') return null
    return { hostname: parsed.hostname.toLowerCase(), port: parsed.port || '80' }
  } catch {
    return null
  }
}

export function isAllowedAnalyticsOrigin(request: Request, configuredSiteUrl?: string): boolean {
  const rawOrigin = request.headers.get('origin')
  if (rawOrigin === null) return true

  const originUrl = parseStrictOrigin(rawOrigin)
  if (!originUrl) return false

  let requestUrl: URL
  try {
    requestUrl = new URL(request.url)
  } catch {
    return false
  }

  let siteUrl: URL | null = null
  try {
    siteUrl = new URL(configuredSiteUrl || process.env.NEXT_PUBLIC_SITE_URL || defaultSiteUrl)
  } catch {
    siteUrl = null
  }

  const hostHeader = firstHeaderToken(request.headers.get('host'))
  const forwardedHost = firstHeaderToken(request.headers.get('x-forwarded-host'))
  const forwardedProto = firstHeaderToken(request.headers.get('x-forwarded-proto'))

  // 1. Trusted configured production site origin (e.g. https://tiendataudioquangngai.id.vn)
  // Header consistency check only confirms the request targets our site; headers never expand the allowlist.
  if (siteUrl && originUrl.origin.toLowerCase() === siteUrl.origin.toLowerCase()) {
    const trustedHost = siteUrl.host.toLowerCase()
    if (forwardedHost && forwardedHost === trustedHost) return true
    if (hostHeader && hostHeader === trustedHost && (!forwardedHost || forwardedHost === trustedHost)) return true
    if (requestUrl.host.toLowerCase() === trustedHost) return true
    return false
  }

  // 2. Direct localhost/loopback dev & test origin (strictly blocked when public proxy headers are present)
  if (isLoopbackHost(originUrl.hostname) && isLoopbackHost(requestUrl.hostname)) {
    if (forwardedProto === 'https') return false
    if (originUrl.protocol !== requestUrl.protocol) return false
    const originPort = effectivePort(originUrl)
    if (originPort !== effectivePort(requestUrl)) return false

    if (forwardedHost) {
      const parsedFwd = parseHostHeader(forwardedHost)
      if (!parsedFwd || !isLoopbackHost(parsedFwd.hostname) || parsedFwd.port !== originPort) return false
    }
    if (hostHeader) {
      const parsedHost = parseHostHeader(hostHeader)
      if (!parsedHost || !isLoopbackHost(parsedHost.hostname) || parsedHost.port !== originPort) return false
    }
    return true
  }

  return false
}
