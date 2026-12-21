import Link from 'next/link'
import { ArrowUpRight, ExternalLink } from 'lucide-react'
import {
  ALLOWED_DASHBOARD_DAYS,
  buildClarityRecordingsUrl,
  computePercentage,
  formatDurationSeconds,
  formatPeriodDelta,
  parseDashboardDays,
} from '@/lib/analytics-insights'
import { getGrowthDashboard } from '@/lib/analytics-repository'
import { getProducts } from '@/lib/catalog'
import { listAllContentPosts } from '@/lib/content-repository'
import { deriveContentSEOInsights } from '@/lib/content-seo'
import { getSEOConfig } from '@/lib/seo-strategy'

export const dynamic = 'force-dynamic'

export default async function SEODashboard({
  searchParams,
}: {
  searchParams?: Promise<{ days?: string | string[] }>
}) {
  const resolvedParams = searchParams ? await searchParams : {}
  const rawDays = Array.isArray(resolvedParams?.days) ? resolvedParams.days[0] : resolvedParams?.days
  const days = parseDashboardDays(rawDays)

  const clarityEnvKey = ['NEXT', 'PUBLIC', 'CLARITY', 'ID'].join('_')
  const clarityUrl = buildClarityRecordingsUrl(process.env[clarityEnvKey])

  const [growth, posts, products, config] = await Promise.all([
    getGrowthDashboard(days),
    listAllContentPosts(),
    getProducts({ limit: 500 }),
    getSEOConfig(),
  ])
  const insights = deriveContentSEOInsights(config, posts)
  const checklistGaps = posts.filter(
    (post) => post.status !== 'archived' && (!post.seo.metaTitle || !post.seo.metaDescription || !post.reviewer),
  ).length
  const publishedArticles = posts.filter((post) => post.status === 'published').length

  const kpiCards = [
    {
      label: `Phiên truy cập / ${days}d`,
      value: String(growth.sessions),
      note: `${formatPeriodDelta(growth.comparison.deltas.sessions)} vs kỳ trước`,
    },
    {
      label: 'Ý định liên hệ',
      value: `${growth.contactIntentRate}%`,
      note: `${growth.contactIntentSessions} phiên · ${formatPeriodDelta(growth.comparison.deltas.contactIntentRate)}`,
    },
    {
      label: 'Lượt bấm Zalo',
      value: String(growth.zaloClicks),
      note: `${formatPeriodDelta(growth.comparison.deltas.zaloClicks)} vs kỳ trước`,
    },
    {
      label: 'Lượt bấm gọi điện',
      value: String(growth.phoneClicks),
      note: `${formatPeriodDelta(growth.comparison.deltas.phoneClicks)} vs kỳ trước`,
    },
    { label: 'Lượt chỉ đường', value: String(growth.mapClicks) },
    {
      label: `Lead form / ${days}d`,
      value: String(growth.leads),
      note: `${growth.conversionRate}% / phiên · ${formatPeriodDelta(growth.comparison.deltas.leads)}`,
    },
    { label: 'Thời gian đọc TB', value: formatDurationSeconds(growth.avgEngagedSeconds) },
    { label: 'Chia sẻ bài viết', value: String(growth.socialShares) },
    { label: 'Lượt xem bài viết', value: String(growth.articleViews), note: `${growth.articleCTAs} CTA` },
    { label: 'Lượt xem sản phẩm', value: String(growth.productViews), note: `${growth.productCTAs} CTA` },
  ]

  const seoCards = [
    { label: 'Bài đã xuất bản', value: publishedArticles },
    { label: 'Từ khóa chưa phủ', value: insights.uncoveredKeywords.length },
    { label: 'Thiếu metadata / duyệt', value: checklistGaps },
  ]

  const scrollMax = Math.max(growth.scrollFunnel.p25, 1)
  const scrollSteps = [
    { label: 'Cuộn 25%', count: growth.scrollFunnel.p25 },
    { label: 'Cuộn 50%', count: growth.scrollFunnel.p50 },
    { label: 'Cuộn 75%', count: growth.scrollFunnel.p75 },
    { label: 'Cuộn 100%', count: growth.scrollFunnel.p100 },
  ]

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div className="min-w-0">
          <h1 className="page-title">Bảng điều khiển chuyển đổi</h1>
          <p className="page-subtitle">
            Tổng hợp hành vi {days} ngày gần nhất từ MongoDB (không tính trang quản trị), kèm so sánh kỳ trước.
          </p>
        </div>
        <div className="page-actions">
          {clarityUrl && (
            <a
              data-testid="dashboard-clarity-link"
              href={clarityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              <span>Mở Clarity Recordings</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
          <Link href="/admin/seo/strategy" className="btn btn-primary">
            <span>Mở keyword map</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Period switcher */}
      <nav className="tab-strip" aria-label="Chọn khoảng thời gian thống kê">
        {ALLOWED_DASHBOARD_DAYS.map((period) => {
          const active = period === days
          return (
            <Link
              key={period}
              href={`/admin/seo/dashboard?days=${period}`}
              aria-current={active ? 'page' : undefined}
              className={`tab-pill no-underline${active ? ' active' : ''}`}
            >
              <span>{period} ngày</span>
            </Link>
          )
        })}
      </nav>

      {/* Primary Behavior & Conversion KPIs */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label={`Chỉ số chuyển đổi ${days} ngày`}>
        {kpiCards.map((card) => (
          <div key={card.label} className="stat-card">
            <p className="stat-value tabular-nums">{card.value}</p>
            <p className="stat-label">{card.label}</p>
            {card.note && <p className="stat-subtext break-words tabular-nums">{card.note}</p>}
          </div>
        ))}
      </section>

      {/* SEO Health Summary */}
      <section className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Tổng quan sức khỏe SEO">
        {seoCards.map((card) => (
          <div key={card.label} className="card flex items-center justify-between gap-3 py-4">
            <span className="text-xs font-semibold text-[var(--muted)]">{card.label}</span>
            <span className="text-xl font-bold tabular-nums text-[var(--text)]">{card.value}</span>
          </div>
        ))}
      </section>

      {/* Scroll Funnel & Traffic Sources */}
      <div className="dashboard-split">
        <section data-testid="dashboard-scroll-funnel" className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Phễu cuộn trang</h2>
              <p className="page-subtitle">Số cặp (phiên, đường dẫn) đạt từng mốc cuộn thực tế.</p>
            </div>
          </div>
          <div className="grid gap-3.5">
            {scrollSteps.map((step) => {
              const pct = growth.scrollFunnel.p25 > 0 ? computePercentage(step.count, scrollMax) : 0
              return (
                <div key={step.label} className="min-w-0">
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[var(--text)]">{step.label}</span>
                    <span className="tabular-nums text-[var(--muted)]">
                      {step.count} lượt ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--surface-subtle)]">
                    <div
                      className="h-full rounded-sm bg-[var(--accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section data-testid="dashboard-traffic-sources" className="table-wrap">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <h2 className="card-title">Chuyển đổi theo nguồn (first-touch)</h2>
            <p className="page-subtitle">Phân bổ phiên truy cập theo nguồn đầu tiên.</p>
          </div>
          {growth.topSources.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="admin-table min-w-[420px]">
                <thead>
                  <tr>
                    <th>Nguồn</th>
                    <th className="text-right">Phiên</th>
                    <th className="text-right">Ý định liên hệ</th>
                    <th className="text-right">Tỷ lệ</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topSources.map((row) => (
                    <tr key={row.source}>
                      <td className="font-semibold text-[var(--text)]">{row.source}</td>
                      <td className="text-right tabular-nums">{row.sessions}</td>
                      <td className="text-right tabular-nums">{row.intentSessions}</td>
                      <td className="text-right font-semibold tabular-nums text-[var(--accent-text)]">
                        {row.conversionRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--muted)]">
              Chưa có phiên truy cập được ghi nhận trong {days} ngày gần nhất.
            </p>
          )}
        </section>
      </div>

      {/* Top Paths */}
      <section data-testid="dashboard-top-paths" className="table-wrap mt-6">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="card-title">Top trang có lượt xem &amp; tương tác</h2>
          <p className="page-subtitle">Đường dẫn công khai thu hút nhiều lượt đọc và hành động liên hệ nhất.</p>
        </div>
        {growth.topPaths.length ? (
          <div className="max-w-full overflow-x-auto">
            <table className="admin-table min-w-[600px]">
              <thead>
                <tr>
                  <th>Đường dẫn</th>
                  <th className="text-right">Lượt xem</th>
                  <th className="text-right">Tương tác</th>
                  <th className="text-right">Cuộn 50%</th>
                  <th className="text-right">Cuộn 100%</th>
                  <th className="text-right">Đọc TB</th>
                </tr>
              </thead>
              <tbody>
                {growth.topPaths.map((row) => (
                  <tr key={row.path}>
                    <td className="mono text-xs font-medium text-[var(--text)]">{row.path}</td>
                    <td className="text-right tabular-nums">{row.views}</td>
                    <td className="text-right tabular-nums">{row.intentEvents}</td>
                    <td className="text-right tabular-nums">{row.scroll50}</td>
                    <td className="text-right tabular-nums">{row.scroll100}</td>
                    <td className="text-right tabular-nums">{formatDurationSeconds(row.avgEngagedSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-8 text-sm text-[var(--muted)]">
            Chưa có event trang công khai nào trong {days} ngày gần nhất.
          </p>
        )}
      </section>

      {/* Top Articles & Top Products */}
      <div className="dashboard-split">
        <section data-testid="dashboard-top-articles" className="table-wrap">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <h2 className="card-title">Bài kiến thức có lượt xem</h2>
            <p className="page-subtitle">Hiệu suất chuyển đổi theo từng bài viết.</p>
          </div>
          {growth.topArticles.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="admin-table min-w-[460px]">
                <thead>
                  <tr>
                    <th>Bài viết</th>
                    <th className="text-right">Xem</th>
                    <th className="text-right">CTA</th>
                    <th className="text-right">Zalo</th>
                    <th className="text-right">Gọi</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topArticles.map((row) => {
                    const post = posts.find((item) => item.id === row.postId)
                    return (
                      <tr key={row.postId}>
                        <td>
                          {post ? (
                            <Link
                              href={`/kien-thuc/${post.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[var(--text)] hover:text-[var(--accent-text)] hover:underline"
                            >
                              {post.title}
                            </Link>
                          ) : (
                            <span className="mono text-xs text-[var(--text)]">{row.postId}</span>
                          )}
                        </td>
                        <td className="text-right tabular-nums">{row.views}</td>
                        <td className="text-right tabular-nums">{row.ctas}</td>
                        <td className="text-right tabular-nums">{row.zaloClicks}</td>
                        <td className="text-right tabular-nums">{row.phoneClicks}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--muted)]">
              Chưa có event bài viết trong {days} ngày gần nhất.
            </p>
          )}
        </section>

        <section data-testid="dashboard-top-products" className="table-wrap">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <h2 className="card-title">Sản phẩm được quan tâm</h2>
            <p className="page-subtitle">Sản phẩm tạo nhiều CTA và lượt bấm Zalo.</p>
          </div>
          {growth.topProducts.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="admin-table min-w-[420px]">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th className="text-right">Xem</th>
                    <th className="text-right">CTA</th>
                    <th className="text-right">Zalo</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topProducts.map((row) => {
                    const product = products.find((item) => item.id === row.productId)
                    return (
                      <tr key={row.productId}>
                        <td>
                          {product ? (
                            <Link
                              href={`/san-pham/${product.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[var(--text)] hover:text-[var(--accent-text)] hover:underline"
                            >
                              {product.name}
                            </Link>
                          ) : (
                            <span className="mono text-xs text-[var(--text)]">{row.productId}</span>
                          )}
                        </td>
                        <td className="text-right tabular-nums">{row.views}</td>
                        <td className="text-right tabular-nums">{row.ctas}</td>
                        <td className="text-right tabular-nums">{row.zaloClicks}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--muted)]">
              Chưa có event sản phẩm trong {days} ngày gần nhất.
            </p>
          )}
        </section>
      </div>

      {/* SEO Coverage & Cannibalization */}
      <div className="dashboard-split">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Keyword cần content</h2>
              <p className="page-subtitle">Coverage gaps — chưa có bài viết phủ.</p>
            </div>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {insights.uncoveredKeywords.length ? (
              insights.uncoveredKeywords.map(({ keyword }) => (
                <div
                  key={keyword.id}
                  className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <span className="min-w-0 break-words font-medium text-[var(--text)]">{keyword.term}</span>
                  <span className="mono min-w-0 break-all text-xs text-[var(--muted)] sm:max-w-[55%] sm:break-words sm:text-right">
                    {keyword.targetPage}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-2 text-sm text-[var(--muted)]">Chưa có keyword orphan.</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Cùng keyword, nhiều bài published</h2>
              <p className="page-subtitle">Cannibalization — cần chọn URL chính.</p>
            </div>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {insights.cannibalizedKeywords.length ? (
              insights.cannibalizedKeywords.map(({ keyword, publishedPostIds }) => (
                <div key={keyword.id} className="py-3 text-sm">
                  <p className="font-medium text-[var(--text)]">{keyword.term}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {publishedPostIds.length} bài published — cần chọn URL chính
                  </p>
                </div>
              ))
            ) : (
              <p className="py-2 text-sm text-[var(--muted)]">Chưa phát hiện cannibalization.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
