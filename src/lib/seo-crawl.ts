import type { MetadataRoute } from 'next'
import type { Combo } from '@/lib/data'

export function safeSitemapDate(value?: string, fallback?: string): Date {
  for (const candidate of [value, fallback]) {
    if (!candidate) continue
    const date = new Date(candidate)
    if (Number.isFinite(date.getTime())) return date
  }
  return new Date(0)
}

export function buildComboSitemapEntries(
  combos: Combo[],
  baseUrl: string,
  fallbackUpdatedAt?: string,
): MetadataRoute.Sitemap {
  const normalizedBase = baseUrl.replace(/\/$/, '')
  return combos
    .filter((combo) => combo.status === 'active' && Boolean(combo.slug?.trim()))
    .map((combo) => {
      const slug = combo.slug.trim()
      const thumb = combo.thumbnail?.trim() || ''
      const hasSafeImage =
        thumb.startsWith('http://') || thumb.startsWith('https://') || thumb.startsWith('/uploads/')
      const images = hasSafeImage
        ? [thumb.startsWith('http') ? thumb : `${normalizedBase}${thumb}`]
        : undefined
      return {
        url: `${normalizedBase}/combos/${slug}`,
        lastModified: safeSitemapDate(combo.updatedAt || combo.createdAt, fallbackUpdatedAt),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
        ...(images ? { images } : {}),
      }
    })
}

export function shouldNoFollowHref(
  href: string,
  options: { allowSingleParams?: readonly string[] } = {},
): boolean {
  if (!href) return false
  const withoutHash = href.split('#', 1)[0]
  const queryIndex = withoutHash.indexOf('?')
  if (queryIndex === -1) return false

  const queryString = withoutHash.slice(queryIndex + 1)
  if (!queryString) return false

  const entries = Array.from(new URLSearchParams(queryString).entries())
  if (entries.length === 0) return false
  if (entries.some(([, value]) => !value.trim())) return true
  if (entries.length > 1) return true

  const [singleKey] = entries[0]
  return !(options.allowSingleParams?.includes(singleKey) ?? false)
}
