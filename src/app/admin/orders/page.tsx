import Link from 'next/link'
import { ArrowRight, Package, Users } from 'lucide-react'

export default function AdminOrdersDeprecatedPage() {
  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Đơn hàng</h1>
          <p className="page-subtitle">Trang này đã ngưng dùng dữ liệu mẫu.</p>
        </div>
      </div>

      <section className="card max-w-2xl">
        <h2 className="card-title">Tiến Đạt Audio hiện vận hành theo luồng tư vấn &amp; báo giá</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Dữ liệu giỏ hàng/đơn hàng giả lập trước đây đã được gỡ bỏ để tránh nhầm lẫn. Mọi nhu cầu mua hàng và lắp đặt từ website được tiếp nhận trực tiếp tại mục Yêu cầu tư vấn (có cảnh báo Zalo Bot).
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/admin/contacts" className="btn btn-primary">
            <Users size={15} aria-hidden="true" />
            <span>Mở yêu cầu tư vấn</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <Link href="/admin/products" className="btn btn-secondary">
            <Package size={15} aria-hidden="true" />
            <span>Quản lý sản phẩm</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
