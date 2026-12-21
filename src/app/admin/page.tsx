import Link from 'next/link'
import { ArrowUpRight, BarChart3, FileText, Package, Tags, Users } from 'lucide-react'
import { getGrowthDashboard } from '@/lib/analytics-repository'
import { deriveContentSEOInsights } from '@/lib/content-seo'
import { listAllContentPosts } from '@/lib/content-repository'
import { getDashboardStats, getProducts } from '@/lib/catalog'
import { getSEOConfig } from '@/lib/seo-strategy'

const PIPELINE_LABELS: Record<string, string> = {
  idea: 'Ý tưởng',
  draft: 'Bản nháp',
  review: 'Chờ duyệt',
  scheduled: 'Hẹn giờ',
  published: 'Đã xuất bản',
  archived: 'Lưu trữ',
}

export default async function AdminDashboardPage() {
  const [stats, products, growth, posts, seo] = await Promise.all([
    getDashboardStats(),
    getProducts({ limit: 5 }),
    getGrowthDashboard(30),
    listAllContentPosts(),
    getSEOConfig(),
  ])
  const insights = deriveContentSEOInsights(seo, posts)
  const statuses = ['idea', 'draft', 'review', 'scheduled', 'published', 'archived'] as const
  const statusCounts = Object.fromEntries(
    statuses.map((status) => [status, posts.filter((post) => post.status === status).length]),
  )

  const cards = [
    { icon: Package, label: 'Sản phẩm', value: stats.products, href: '/admin/products' },
    { icon: Tags, label: 'Danh mục', value: stats.categories, href: '/admin/categories' },
    { icon: FileText, label: 'Bài đã xuất bản', value: statusCounts.published, href: '/admin/posts?status=published' },
    { icon: Users, label: 'Lead 30 ngày', value: growth.leads, href: '/admin/contacts' },
    { icon: BarChart3, label: 'Lượt xem bài viết', value: growth.articleViews, href: '/admin/seo/dashboard' },
  ]

  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Tổng quan vận hành</h1>
          <p className="page-subtitle">
            Sản phẩm, nội dung SEO và chuyển đổi được tổng hợp trực tiếp từ MongoDB.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/admin/contacts" className="btn btn-secondary">
            <span>Xem yêu cầu tư vấn</span>
          </Link>
          <Link href="/admin/seo/dashboard" className="btn btn-primary">
            <span>Dashboard chuyển đổi</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <section className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Chỉ số tổng quan">
        {cards.map(({ icon: Icon, label, value, href }) => (
          <Link key={label} href={href} className="stat-card">
            <div className="stat-card-top">
              <span className="stat-label">{label}</span>
              <Icon size={16} aria-hidden="true" />
            </div>
            <p className="stat-value tabular-nums">{String(value).padStart(2, '0')}</p>
            <span className="stat-subtext">Mở quản lý</span>
          </Link>
        ))}
      </section>

      <div className="dashboard-split">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Trạng thái bài viết</h2>
              <p className="page-subtitle">Tiến độ biên tập theo từng bước workflow.</p>
            </div>
            <Link href="/admin/posts" className="btn btn-secondary btn-sm">
              <span>Quản lý</span>
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {statuses.map((status) => (
              <Link
                key={status}
                href={`/admin/posts?status=${status}`}
                className="form-inset-panel block no-underline hover:bg-[var(--surface-subtle)]"
              >
                <p className="text-xl font-bold tabular-nums text-[var(--text)]">{statusCounts[status]}</p>
                <p className="mt-1 text-xs font-semibold text-[var(--muted)]">{PIPELINE_LABELS[status]}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Chuyển đổi 30 ngày</h2>
              <p className="page-subtitle">Tỷ lệ gửi yêu cầu tư vấn trên tổng phiên truy cập.</p>
            </div>
            <span className="badge badge-accent tabular-nums">{growth.conversionRate}%</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="form-inset-panel">
              <p className="text-xl font-bold tabular-nums text-[var(--text)]">{growth.sessions}</p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">Phiên truy cập</p>
            </div>
            <div className="form-inset-panel">
              <p className="text-xl font-bold tabular-nums text-[var(--text)]">{growth.articleCTAs}</p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">CTA trong bài</p>
            </div>
            <div className="form-inset-panel">
              <p className="text-xl font-bold tabular-nums text-[var(--text)]">{growth.phoneClicks}</p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">Lượt gọi điện</p>
            </div>
            <div className="form-inset-panel">
              <p className="text-xl font-bold tabular-nums text-[var(--text)]">{growth.zaloClicks}</p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">Lượt bấm Zalo</p>
            </div>
          </div>
        </section>
      </div>

      <div className="dashboard-split">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Sản phẩm nổi bật</h2>
              <p className="page-subtitle">5 sản phẩm mới cập nhật gần nhất.</p>
            </div>
            <Link href="/admin/products" className="btn btn-secondary btn-sm">
              <span>Quản lý</span>
            </Link>
          </div>
          {products.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Chưa có sản phẩm trong catalog.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {products.map((product) => (
                <Link
                  key={product.id}
                  href={`/san-pham/${product.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-4 py-3 text-sm no-underline hover:text-[var(--accent-text)]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--text)]">{product.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {product.brand} / {product.category}
                    </p>
                  </div>
                  <span className={`badge ${product.inStock ? 'badge-success' : 'badge-warning'}`}>
                    {product.inStock ? 'Đang bán' : 'Tạm ẩn'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Khoảng trống SEO</h2>
              <p className="page-subtitle">
                {insights.uncoveredKeywords.length} từ khóa chưa có bài viết phủ nội dung.
              </p>
            </div>
            <Link href="/admin/seo/strategy" className="btn btn-secondary btn-sm">
              <span>Chi tiết</span>
            </Link>
          </div>
          {insights.uncoveredKeywords.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Tất cả từ khóa mục tiêu đều đã được phủ.</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {insights.uncoveredKeywords.slice(0, 5).map(({ keyword }) => (
                <div key={keyword.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0 break-words font-medium text-[var(--text)]">{keyword.term}</span>
                  <span className="badge shrink-0">{keyword.cluster}</span>
                </div>
              ))}
            </div>
          )}
          {insights.cannibalizedKeywords.length > 0 && (
            <div className="alert-banner alert-warning mt-4">
              Phát hiện {insights.cannibalizedKeywords.length} từ khóa có nguy cơ cannibalization.
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
