import Link from 'next/link'
import { ArrowRight, ExternalLink, Settings } from 'lucide-react'

export default function AdminThemeInfoPage() {
  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Giao diện website</h1>
          <p className="page-subtitle">Thông tin quản trị giao diện công khai và trang quản trị.</p>
        </div>
      </div>

      <section className="card max-w-2xl">
        <h2 className="card-title">Cơ chế giao diện hiện tại</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Trang quản trị sử dụng chuẩn Soft Neutral nền sáng cố định để giảm mỏi mắt khi thao tác lâu. Website công khai hỗ trợ chuyển đổi sáng/tối trực tiếp ở thanh điều hướng và lưu lựa chọn trên trình duyệt khách truy cập.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/" className="btn btn-primary">
            <span>Xem website công khai</span>
            <ExternalLink size={14} aria-hidden="true" />
          </Link>
          <Link href="/admin/settings" className="btn btn-secondary">
            <Settings size={15} aria-hidden="true" />
            <span>Về cài đặt</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  )
}
