import Link from 'next/link'
import { ArrowRight, Compass, Settings } from 'lucide-react'

export default function AdminHomepageDeprecatedPage() {
  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Trang chủ</h1>
          <p className="page-subtitle">Trang chỉnh sửa giả lập trước đây đã được gỡ bỏ.</p>
        </div>
      </div>

      <section className="card max-w-2xl">
        <h2 className="card-title">Quản lý nội dung hiển thị từ nguồn dữ liệu thật</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Thông tin thương hiệu, địa chỉ, giờ mở cửa và kênh liên hệ được đồng bộ từ Hồ sơ doanh nghiệp (NAP). Chiến lược từ khóa và thông điệp định vị AI được quản lý tại Keyword &amp; GEO/AIO.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/admin/settings" className="btn btn-primary">
            <Settings size={15} aria-hidden="true" />
            <span>Hồ sơ doanh nghiệp (NAP)</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <Link href="/admin/seo/strategy" className="btn btn-secondary">
            <Compass size={15} aria-hidden="true" />
            <span>Keyword &amp; GEO/AIO</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
