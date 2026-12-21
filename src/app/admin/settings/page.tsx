import Link from 'next/link'
import { ArrowUpRight, Bell, Database, KeyRound, LineChart, ServerCog } from 'lucide-react'
import AdminBusinessProfileManager from '@/components/admin/AdminBusinessProfileManager'
import AdminSystemHealthCard from '@/components/admin/AdminSystemHealthCard'

const ENV_GROUPS = [
  {
    icon: Database,
    title: 'MongoDB',
    description: 'Cơ sở dữ liệu chính cho sản phẩm, lead, bài viết và analytics.',
    vars: ['MONGODB_URI', 'MONGODB_DB'],
  },
  {
    icon: KeyRound,
    title: 'Xác thực quản trị',
    description: 'Tài khoản admin và khóa ký session cookie HttpOnly.',
    vars: ['ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH', 'SESSION_SECRET'],
  },
  {
    icon: ServerCog,
    title: 'Cấu hình ứng dụng',
    description: 'URL canonical công khai dùng cho sitemap, schema và metadata.',
    vars: ['NEXT_PUBLIC_SITE_URL'],
  },
  {
    icon: Bell,
    title: 'Cảnh báo Zalo Bot',
    description: 'Thông báo tức thời khi có lead tư vấn mới (runtime env).',
    vars: ['ZALO_BOT_TOKEN', 'ZALO_BOT_CHAT_ID'],
  },
  {
    icon: LineChart,
    title: 'Microsoft Clarity',
    description: 'Heatmap và session replay tải trễ ngoài trang quản trị.',
    vars: ['NEXT_PUBLIC_CLARITY_ID'],
  },
]

export default function AdminSettingsPage() {
  return (
    <div className="min-w-0 pb-10">
      <div className="page-header">
        <div>
          <h1 className="page-title">Cài đặt hệ thống</h1>
          <p className="page-subtitle">
            Thông tin công khai được lưu trong MongoDB. Secret chỉ cấu hình trong biến môi trường trên máy chủ.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/admin" className="btn btn-secondary">
            <span>Về tổng quan</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <AdminBusinessProfileManager />

      <AdminSystemHealthCard />

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Biến môi trường &amp; tích hợp</h2>
            <p className="page-subtitle">Chỉ hiển thị tên biến để đối soát cấu hình, không đọc hay lộ giá trị bí mật.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ENV_GROUPS.map(({ icon: Icon, title, description, vars }) => (
            <div key={title} className="form-inset-panel">
              <div className="flex items-center gap-2">
                <Icon size={16} aria-hidden="true" className="text-[var(--accent-text)]" />
                <p className="text-sm font-bold text-[var(--text)]">{title}</p>
              </div>
              <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {vars.map((envName) => (
                  <span key={envName} className="badge mono">
                    {envName}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Checklist triển khai</h2>
            <p className="page-subtitle">Các bước an toàn khi vận hành trên VPS production.</p>
          </div>
        </div>
        <ol className="grid gap-2.5 text-sm leading-6 text-[var(--text-secondary)]">
          <li>01. Tạo database và user MongoDB riêng cho ứng dụng với quyền tối thiểu.</li>
          <li>
            02. Tạo mật khẩu hash bằng lệnh{' '}
            <code className="mono rounded-sm bg-[var(--surface-subtle)] px-1.5 py-0.5 text-xs text-[var(--text)]">
              npm run db:hash-password -- &quot;...&quot;
            </code>
          </li>
          <li>03. Chạy migration nội dung ở chế độ dry-run, sao lưu DB trước khi áp dụng thật.</li>
          <li>04. Luôn đặt reverse proxy Nginx/Caddy bật HTTPS phía trước khu vực quản trị.</li>
        </ol>
      </section>
    </div>
  )
}
