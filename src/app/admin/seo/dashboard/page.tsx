import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { computePercentage, formatDurationSeconds } from '@/lib/analytics-insights'
import { getGrowthDashboard } from '@/lib/analytics-repository'
import { getProducts } from '@/lib/catalog'
import { listAllContentPosts } from '@/lib/content-repository'
import { deriveContentSEOInsights } from '@/lib/content-seo'
import { getSEOConfig } from '@/lib/seo-strategy'

export const dynamic = 'force-dynamic'

export default async function SEODashboard() {
  const [growth, posts, products, config] = await Promise.all([
    getGrowthDashboard(30),
    listAllContentPosts(),
    getProducts({ limit: 500 }),
    getSEOConfig(),
  ])
  const insights = deriveContentSEOInsights(config, posts)
  const checklistGaps = posts.filter((post) => post.status !== 'archived' && (!post.seo.metaTitle || !post.seo.metaDescription || !post.reviewer)).length
  const publishedArticles = posts.filter((post) => post.status === 'published').length

  const kpiCards = [
    { label: 'Phiên truy cập / 30d', value: String(growth.sessions) },
    { label: 'Tỷ lệ có ý định liên hệ', value: `${growth.contactIntentRate}%`, note: `${growth.contactIntentSessions} phiên` },
    { label: 'Lượt bấm Zalo', value: String(growth.zaloClicks) },
    { label: 'Lượt bấm gọi điện', value: String(growth.phoneClicks) },
    { label: 'Lượt chỉ đường', value: String(growth.mapClicks) },
    { label: 'Lead form / 30d', value: String(growth.leads), note: `${growth.conversionRate}% / phiên` },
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
    <div className="mx-auto max-w-[1400px] min-w-0 pb-20">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--sonic-gold-hover)]">SEO &amp; Hành vi chuyển đổi / 30 ngày</p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.04em] text-[var(--sonic-text-strong)] sm:text-4xl">Bảng điều khiển chuyển đổi.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--sonic-text)]">
            Tổng hợp dữ liệu thật từ MongoDB (không gồm trang quản trị). Không dùng số liệu giả lập hay điểm xếp hạng ảo.
          </p>
        </div>
        <Link
          href="/admin/seo/strategy"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-[var(--sonic-gold-hover)] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[var(--sonic-button-text)] transition-opacity hover:opacity-90"
        >
          <span>Mở keyword map</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {/* Primary Behavior & Conversion KPIs */}
      <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpiCards.map((card) => (
          <div key={card.label} className="sonic-panel min-w-0 rounded-md p-4 sm:p-5">
            <p className="text-2xl font-bold tabular-nums text-[var(--sonic-text-strong)] sm:text-3xl">{card.value}</p>
            <p className="mt-1.5 text-xs font-semibold text-[var(--sonic-text)]">{card.label}</p>
            {card.note && <p className="mt-0.5 text-xs tabular-nums text-[var(--sonic-muted)]">{card.note}</p>}
          </div>
        ))}
      </section>

      {/* SEO Health Summary */}
      <section className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {seoCards.map((card) => (
          <div key={card.label} className="sonic-panel flex min-w-0 items-center justify-between rounded-md px-5 py-4">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--sonic-muted)]">{card.label}</span>
            <span className="text-xl font-bold tabular-nums text-[var(--sonic-text-strong)]">{card.value}</span>
          </div>
        ))}
      </section>

      {/* Scroll Funnel & Traffic Sources */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section data-testid="dashboard-scroll-funnel" className="sonic-panel min-w-0 rounded-md p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Mức độ đọc nội dung</p>
          <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Phễu cuộn trang</h2>
          <p className="mt-1 text-xs text-[var(--sonic-muted)]">Số cặp (phiên, đường dẫn) thực tế đạt từng mốc cuộn trên trang công khai.</p>
          <div className="mt-5 grid gap-3.5">
            {scrollSteps.map((step) => {
              const pct = growth.scrollFunnel.p25 > 0 ? computePercentage(step.count, scrollMax) : 0
              return (
                <div key={step.label} className="min-w-0">
                  <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[var(--sonic-text)]">{step.label}</span>
                    <span className="tabular-nums text-[var(--sonic-muted)]">{step.count} lượt ({pct}%)</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--sonic-surface-raised)]">
                    <div
                      className="h-full rounded-sm bg-[var(--sonic-gold-hover)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section data-testid="dashboard-traffic-sources" className="sonic-panel min-w-0 overflow-hidden rounded-md">
          <div className="border-b border-[var(--sonic-line)] px-5 py-4 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Nguồn truy cập</p>
            <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Chuyển đổi theo nguồn (first-touch)</h2>
          </div>
          {growth.topSources.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sonic-surface-raised)] text-[var(--sonic-text)]">
                    <th className="px-4 py-3 font-semibold">Nguồn</th>
                    <th className="px-4 py-3 text-right font-semibold">Phiên</th>
                    <th className="px-4 py-3 text-right font-semibold">Có ý định liên hệ</th>
                    <th className="px-4 py-3 text-right font-semibold">Tỷ lệ</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topSources.map((row) => (
                    <tr key={row.source} className="border-t border-[var(--sonic-line)] text-[var(--sonic-text)]">
                      <td className="px-4 py-3 font-semibold text-[var(--sonic-text-strong)]">{row.source}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.sessions}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.intentSessions}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--sonic-gold-hover)]">{row.conversionRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--sonic-muted)] sm:px-6">Chưa có phiên truy cập được ghi nhận trong 30 ngày gần nhất.</p>
          )}
        </section>
      </div>

      {/* Top Paths */}
      <section data-testid="dashboard-top-paths" className="sonic-panel mt-8 min-w-0 overflow-hidden rounded-md">
        <div className="border-b border-[var(--sonic-line)] px-5 py-4 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Trang đích hiệu quả</p>
          <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Top trang có lượt xem &amp; tương tác</h2>
        </div>
        {growth.topPaths.length ? (
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[var(--sonic-surface-raised)] text-[var(--sonic-text)]">
                  <th className="px-4 py-3 font-semibold">Đường dẫn</th>
                  <th className="px-4 py-3 text-right font-semibold">Lượt xem</th>
                  <th className="px-4 py-3 text-right font-semibold">Tương tác liên hệ</th>
                  <th className="px-4 py-3 text-right font-semibold">Cuộn 50%</th>
                  <th className="px-4 py-3 text-right font-semibold">Cuộn 100%</th>
                  <th className="px-4 py-3 text-right font-semibold">Đọc TB</th>
                </tr>
              </thead>
              <tbody>
                {growth.topPaths.map((row) => (
                  <tr key={row.path} className="border-t border-[var(--sonic-line)] text-[var(--sonic-text)]">
                    <td className="px-4 py-3 font-mono text-xs text-[var(--sonic-text-strong)]">{row.path}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.views}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.intentEvents}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.scroll50}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.scroll100}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatDurationSeconds(row.avgEngagedSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-8 text-sm text-[var(--sonic-muted)] sm:px-6">Chưa có event trang công khai nào trong 30 ngày gần nhất.</p>
        )}
      </section>

      {/* Top Articles & Top Products */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section data-testid="dashboard-top-articles" className="sonic-panel min-w-0 overflow-hidden rounded-md">
          <div className="border-b border-[var(--sonic-line)] px-5 py-4 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Hiệu suất bài viết</p>
            <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Bài kiến thức có lượt xem</h2>
          </div>
          {growth.topArticles.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sonic-surface-raised)] text-[var(--sonic-text)]">
                    <th className="px-4 py-3 font-semibold">Bài viết</th>
                    <th className="px-4 py-3 text-right font-semibold">Xem</th>
                    <th className="px-4 py-3 text-right font-semibold">CTA</th>
                    <th className="px-4 py-3 text-right font-semibold">Zalo</th>
                    <th className="px-4 py-3 text-right font-semibold">Gọi</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topArticles.map((row) => {
                    const post = posts.find((item) => item.id === row.postId)
                    return (
                      <tr key={row.postId} className="border-t border-[var(--sonic-line)] text-[var(--sonic-text)]">
                        <td className="px-4 py-3">
                          {post ? (
                            <Link href={`/kien-thuc/${post.slug}`} target="_blank" className="font-semibold text-[var(--sonic-text-strong)] hover:text-[var(--sonic-gold-hover)] hover:underline">
                              {post.title}
                            </Link>
                          ) : (
                            <span className="font-mono text-[var(--sonic-text-strong)]">{row.postId}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.views}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.ctas}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.zaloClicks}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.phoneClicks}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--sonic-muted)] sm:px-6">Chưa có event bài viết trong 30 ngày gần nhất.</p>
          )}
        </section>

        <section data-testid="dashboard-top-products" className="sonic-panel min-w-0 overflow-hidden rounded-md">
          <div className="border-b border-[var(--sonic-line)] px-5 py-4 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Hiệu suất sản phẩm</p>
            <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Sản phẩm được quan tâm</h2>
          </div>
          {growth.topProducts.length ? (
            <div className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sonic-surface-raised)] text-[var(--sonic-text)]">
                    <th className="px-4 py-3 font-semibold">Sản phẩm</th>
                    <th className="px-4 py-3 text-right font-semibold">Xem</th>
                    <th className="px-4 py-3 text-right font-semibold">CTA</th>
                    <th className="px-4 py-3 text-right font-semibold">Zalo</th>
                  </tr>
                </thead>
                <tbody>
                  {growth.topProducts.map((row) => {
                    const product = products.find((item) => item.id === row.productId)
                    return (
                      <tr key={row.productId} className="border-t border-[var(--sonic-line)] text-[var(--sonic-text)]">
                        <td className="px-4 py-3">
                          {product ? (
                            <Link href={`/san-pham/${product.slug}`} target="_blank" className="font-semibold text-[var(--sonic-text-strong)] hover:text-[var(--sonic-gold-hover)] hover:underline">
                              {product.name}
                            </Link>
                          ) : (
                            <span className="font-mono text-[var(--sonic-text-strong)]">{row.productId}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.views}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.ctas}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.zaloClicks}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-[var(--sonic-muted)] sm:px-6">Chưa có event sản phẩm trong 30 ngày gần nhất.</p>
          )}
        </section>
      </div>

      {/* SEO Coverage & Cannibalization */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="sonic-panel min-w-0 rounded-md p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Coverage gaps</p>
          <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Keyword cần content</h2>
          <div className="mt-5 grid gap-3">
            {insights.uncoveredKeywords.length ? insights.uncoveredKeywords.map(({ keyword }) => (
              <div key={keyword.id} className="flex flex-col gap-1 border-t border-[var(--sonic-line)] pt-3 text-sm text-[var(--sonic-text)] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <span className="min-w-0 break-words font-medium">{keyword.term}</span>
                <span className="min-w-0 break-all text-xs text-[var(--sonic-muted)] sm:max-w-[55%] sm:break-words sm:text-right">{keyword.targetPage}</span>
              </div>
            )) : <p className="text-sm text-[var(--sonic-muted)]">Chưa có keyword orphan.</p>}
          </div>
        </section>

        <section className="sonic-panel min-w-0 rounded-md p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--sonic-gold-hover)]">Cannibalization</p>
          <h2 className="mt-2 text-xl font-bold text-[var(--sonic-text-strong)]">Cùng keyword, nhiều bài published</h2>
          <div className="mt-5 grid gap-3">
            {insights.cannibalizedKeywords.length ? insights.cannibalizedKeywords.map(({ keyword, publishedPostIds }) => (
              <p key={keyword.id} className="border-t border-[var(--sonic-line)] pt-3 text-sm font-medium text-[var(--sonic-text)]">
                {keyword.term}
                <span className="mt-1 block text-xs font-normal text-[var(--sonic-muted)]">{publishedPostIds.length} bài — cần chọn URL chính</span>
              </p>
            )) : <p className="text-sm text-[var(--sonic-muted)]">Chưa phát hiện cannibalization.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
