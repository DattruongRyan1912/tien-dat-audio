import {
  aggregateTrafficSources,
  classifyTrafficSource,
  computePercentage,
  type TrafficSourceRow,
} from './analytics-insights'
import { CONTACT_INTENT_EVENT_TYPES, type AnalyticsEventInput } from './analytics-types'
import { getDb, hasMongoConfig } from './mongodb'
import { defaultSiteUrl } from './seo'

const ADMIN_PATH_REGEX = /^\/admin(?:\/|\?|#|$)/
let analyticsIndexesPromise: Promise<unknown> | null = null

async function ensureAnalyticsIndexes() {
  if (!hasMongoConfig()) return
  if (!analyticsIndexesPromise) {
    analyticsIndexesPromise = getDb()
      .then((db) => db.collection('analytics_events').createIndex({ createdAt: -1, type: 1 }, { name: 'analytics_events_created_type' }))
      .catch((error) => {
        analyticsIndexesPromise = null
        console.error('[analytics] index creation skipped:', error)
      })
  }
  return analyticsIndexesPromise
}

export async function createAnalyticsEvent(input: AnalyticsEventInput) {
  if (!hasMongoConfig()) return false
  await ensureAnalyticsIndexes()
  const db = await getDb()
  await db.collection('analytics_events').insertOne({ ...input, createdAt: new Date().toISOString() })
  return true
}

function resolveSiteHost(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL || defaultSiteUrl).hostname
  } catch {
    return 'tiendataudioquangngai.id.vn'
  }
}

export interface GrowthDashboardData {
  days: number
  sessions: number
  leads: number
  articleViews: number
  articleCTAs: number
  productViews: number
  productCTAs: number
  phoneClicks: number
  zaloClicks: number
  mapClicks: number
  socialShares: number
  contactIntentSessions: number
  contactIntentRate: number
  conversionRate: number
  avgEngagedSeconds: number
  scrollFunnel: { p25: number; p50: number; p75: number; p100: number }
  topArticles: Array<{ postId: string; views: number; ctas: number; zaloClicks: number; phoneClicks: number }>
  topProducts: Array<{ productId: string; views: number; ctas: number; zaloClicks: number }>
  topSources: TrafficSourceRow[]
  topPaths: Array<{ path: string; views: number; intentEvents: number; scroll50: number; scroll100: number; avgEngagedSeconds: number }>
}

export async function getGrowthDashboard(days = 30): Promise<GrowthDashboardData> {
  if (!hasMongoConfig()) {
    return {
      days,
      sessions: 0,
      leads: 0,
      articleViews: 0,
      articleCTAs: 0,
      productViews: 0,
      productCTAs: 0,
      phoneClicks: 0,
      zaloClicks: 0,
      mapClicks: 0,
      socialShares: 0,
      contactIntentSessions: 0,
      contactIntentRate: 0,
      conversionRate: 0,
      avgEngagedSeconds: 0,
      scrollFunnel: { p25: 0, p50: 0, p75: 0, p100: 0 },
      topArticles: [],
      topProducts: [],
      topSources: [],
      topPaths: [],
    }
  }
  const db = await getDb()
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const eventMatch = { createdAt: { $gte: since }, path: { $not: ADMIN_PATH_REGEX } }
  const intentTypes = [...CONTACT_INTENT_EVENT_TYPES]

  const [
    counts,
    sessionIds,
    intentSessionIds,
    leads,
    engagedStats,
    scrollRows,
    articleRows,
    productRows,
    sourceRows,
    pathRows,
  ] = await Promise.all([
    db.collection('analytics_events').aggregate([
      { $match: eventMatch },
      { $group: { _id: '$type', count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('analytics_events').distinct('sessionId', eventMatch),
    db.collection('analytics_events').distinct('sessionId', { ...eventMatch, type: { $in: intentTypes } }),
    db.collection('leads').countDocuments({ createdAt: { $gte: since }, status: { $ne: 'archived' } }),
    db.collection('analytics_events').aggregate([
      { $match: { ...eventMatch, type: 'engaged_time', engagedSeconds: { $type: 'number', $gte: 1, $lte: 1800 } } },
      { $group: { _id: null, avgSeconds: { $avg: '$engagedSeconds' } } },
    ]).toArray(),
    db.collection('analytics_events').aggregate([
      { $match: { ...eventMatch, type: 'scroll_depth', scrollPercent: { $in: [25, 50, 75, 100] } } },
      { $group: { _id: { percent: '$scrollPercent', sessionId: '$sessionId', path: '$path' } } },
      { $group: { _id: '$_id.percent', count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('analytics_events').aggregate([
      { $match: { ...eventMatch, postId: { $type: 'string', $ne: '' }, type: { $in: ['article_view', 'article_cta', 'zalo_click', 'phone_click'] } } },
      { $group: { _id: { postId: '$postId', type: '$type' }, count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('analytics_events').aggregate([
      { $match: { ...eventMatch, productId: { $type: 'string', $ne: '' }, type: { $in: ['product_view', 'product_cta', 'zalo_click'] } } },
      { $group: { _id: { productId: '$productId', type: '$type' }, count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('analytics_events').aggregate([
      { $match: eventMatch },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: '$sessionId',
          firstReferrer: { $first: '$referrer' },
          firstUtmSource: { $first: '$utm.source' },
          hasIntent: { $max: { $cond: [{ $in: ['$type', intentTypes] }, 1, 0] } },
        },
      },
    ]).toArray(),
    db.collection('analytics_events').aggregate([
      { $match: { ...eventMatch, path: { $type: 'string', $ne: '', $not: ADMIN_PATH_REGEX } } },
      {
        $group: {
          _id: '$path',
          views: { $sum: { $cond: [{ $eq: ['$type', 'page_view'] }, 1, 0] } },
          intentEvents: { $sum: { $cond: [{ $in: ['$type', intentTypes] }, 1, 0] } },
          scroll50Sessions: { $addToSet: { $cond: [{ $and: [{ $eq: ['$type', 'scroll_depth'] }, { $eq: ['$scrollPercent', 50] }] }, '$sessionId', '$$REMOVE'] } },
          scroll100Sessions: { $addToSet: { $cond: [{ $and: [{ $eq: ['$type', 'scroll_depth'] }, { $eq: ['$scrollPercent', 100] }] }, '$sessionId', '$$REMOVE'] } },
          engagedSum: { $sum: { $cond: [{ $and: [{ $eq: ['$type', 'engaged_time'] }, { $isNumber: '$engagedSeconds' }, { $gte: ['$engagedSeconds', 1] }, { $lte: ['$engagedSeconds', 1800] }] }, '$engagedSeconds', 0] } },
          engagedCount: { $sum: { $cond: [{ $and: [{ $eq: ['$type', 'engaged_time'] }, { $isNumber: '$engagedSeconds' }, { $gte: ['$engagedSeconds', 1] }, { $lte: ['$engagedSeconds', 1800] }] }, 1, 0] } },
        },
      },
      { $sort: { views: -1, intentEvents: -1 } },
      { $limit: 10 },
    ]).toArray(),
  ])

  const countMap = new Map(counts.map((item) => [String(item._id), Number(item.count)]))
  const scrollMap = new Map(scrollRows.map((item) => [Number(item._id), Number(item.count)]))

  const articleMap = new Map<string, { postId: string; views: number; ctas: number; zaloClicks: number; phoneClicks: number }>()
  articleRows.forEach((row) => {
    const postId = String(row._id.postId)
    const current = articleMap.get(postId) || { postId, views: 0, ctas: 0, zaloClicks: 0, phoneClicks: 0 }
    if (row._id.type === 'article_view') current.views = Number(row.count)
    if (row._id.type === 'article_cta') current.ctas = Number(row.count)
    if (row._id.type === 'zalo_click') current.zaloClicks = Number(row.count)
    if (row._id.type === 'phone_click') current.phoneClicks = Number(row.count)
    articleMap.set(postId, current)
  })

  const productMap = new Map<string, { productId: string; views: number; ctas: number; zaloClicks: number }>()
  productRows.forEach((row) => {
    const productId = String(row._id.productId)
    const current = productMap.get(productId) || { productId, views: 0, ctas: 0, zaloClicks: 0 }
    if (row._id.type === 'product_view') current.views = Number(row.count)
    if (row._id.type === 'product_cta') current.ctas = Number(row.count)
    if (row._id.type === 'zalo_click') current.zaloClicks = Number(row.count)
    productMap.set(productId, current)
  })

  const siteHost = resolveSiteHost()
  const topSources = aggregateTrafficSources(
    sourceRows.map((row) => ({
      source: classifyTrafficSource(String(row.firstReferrer || ''), String(row.firstUtmSource || ''), siteHost),
      hasIntent: Number(row.hasIntent) > 0,
    })),
    8,
  )

  const topPaths = pathRows.map((row) => {
    const engagedCount = Number(row.engagedCount || 0)
    const engagedSum = Number(row.engagedSum || 0)
    return {
      path: String(row._id),
      views: Number(row.views || 0),
      intentEvents: Number(row.intentEvents || 0),
      scroll50: Array.isArray(row.scroll50Sessions) ? row.scroll50Sessions.length : 0,
      scroll100: Array.isArray(row.scroll100Sessions) ? row.scroll100Sessions.length : 0,
      avgEngagedSeconds: engagedCount > 0 ? Math.round(engagedSum / engagedCount) : 0,
    }
  })

  const sessions = sessionIds.length
  const contactIntentSessions = intentSessionIds.length

  return {
    days,
    sessions,
    leads,
    articleViews: countMap.get('article_view') || 0,
    articleCTAs: countMap.get('article_cta') || 0,
    productViews: countMap.get('product_view') || 0,
    productCTAs: countMap.get('product_cta') || 0,
    phoneClicks: countMap.get('phone_click') || 0,
    zaloClicks: countMap.get('zalo_click') || 0,
    mapClicks: countMap.get('map_click') || 0,
    socialShares: countMap.get('social_share') || 0,
    contactIntentSessions,
    contactIntentRate: computePercentage(contactIntentSessions, sessions),
    conversionRate: computePercentage(leads, sessions),
    avgEngagedSeconds: engagedStats[0]?.avgSeconds ? Math.round(Number(engagedStats[0].avgSeconds)) : 0,
    scrollFunnel: {
      p25: scrollMap.get(25) || 0,
      p50: scrollMap.get(50) || 0,
      p75: scrollMap.get(75) || 0,
      p100: scrollMap.get(100) || 0,
    },
    topArticles: Array.from(articleMap.values()).sort((a, b) => b.views - a.views || b.zaloClicks - a.zaloClicks).slice(0, 10),
    topProducts: Array.from(productMap.values()).sort((a, b) => b.views - a.views || b.zaloClicks - a.zaloClicks).slice(0, 10),
    topSources,
    topPaths,
  }
}
