export const ANALYTICS_EVENT_TYPES = [
  'page_view',
  'article_view',
  'article_cta',
  'product_view',
  'product_cta',
  'phone_click',
  'zalo_click',
  'map_click',
  'contact_submit',
  'social_share',
  'scroll_depth',
  'engaged_time',
] as const

export type AnalyticsEventType = typeof ANALYTICS_EVENT_TYPES[number]

export const CONTACT_INTENT_EVENT_TYPES = [
  'phone_click',
  'zalo_click',
  'map_click',
  'contact_submit',
] as const

export const SCROLL_DEPTH_MILESTONES = [25, 50, 75, 100] as const

export type ScrollDepthPercent = typeof SCROLL_DEPTH_MILESTONES[number]

export interface AnalyticsEventInput {
  type: AnalyticsEventType
  sessionId: string
  path: string
  referrer: string
  postId?: string
  productId?: string
  scrollPercent?: ScrollDepthPercent
  engagedSeconds?: number
  utm?: {
    source?: string
    medium?: string
    campaign?: string
    term?: string
    content?: string
  }
}
