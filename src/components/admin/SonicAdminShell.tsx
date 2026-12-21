'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Calculator,
  Compass,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Radio,
  Settings,
  Tags,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { isAdminNavActive, resolveAdminBreadcrumb } from '@/lib/admin-ui-helpers'

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard }
type NavSection = { title: string; items: NavItem[] }

const navSections: NavSection[] = [
  {
    title: 'Tổng quan',
    items: [
      { href: '/admin', label: 'Tổng quan', icon: LayoutDashboard },
      { href: '/admin/seo/dashboard', label: 'Dashboard chuyển đổi', icon: BarChart3 },
    ],
  },
  {
    title: 'Kinh doanh',
    items: [
      { href: '/admin/contacts', label: 'Yêu cầu tư vấn', icon: Users },
      { href: '/admin/products', label: 'Sản phẩm', icon: Package },
      { href: '/admin/quotes', label: 'Báo giá nhanh', icon: Calculator },
      { href: '/admin/categories', label: 'Danh mục', icon: Tags },
      { href: '/admin/brands', label: 'Thương hiệu', icon: Tags },
    ],
  },
  {
    title: 'Nội dung & SEO',
    items: [
      { href: '/admin/posts', label: 'Bài viết', icon: FileText },
      { href: '/admin/social-posts', label: 'Góc Audio', icon: Radio },
      { href: '/admin/seo/strategy', label: 'Keyword & GEO/AIO', icon: Compass },
      { href: '/admin/seo', label: 'Cấu hình SEO', icon: Globe },
    ],
  },
  {
    title: 'Hệ thống',
    items: [
      { href: '/admin/assistant', label: 'Audio Assistant', icon: Bot },
      { href: '/admin/audit-logs', label: 'Nhật ký hoạt động', icon: History },
      { href: '/admin/settings', label: 'Cài đặt', icon: Settings },
    ],
  },
]

const ALL_NAV_HREFS = navSections.flatMap((section) => section.items.map((item) => item.href))

export default function SonicAdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (pathname === '/admin/login') return <>{children}</>

  const breadcrumbCurrent = resolveAdminBreadcrumb(pathname)

  async function logout() {
    await fetch('/api/admin/login', { method: 'DELETE' })
    window.location.href = '/admin/login'
  }

  return (
    <div className="admin-portal">
      <aside className={`admin-sidebar${open ? ' open' : ''}`} aria-label="Điều hướng quản trị">
        <div className="admin-sidebar-header">
          <Link href="/admin" className="admin-brand-link">
            <span className="brand-mark" aria-hidden="true">TD</span>
            <span className="admin-brand-text">
              <span className="admin-brand-title">Tiến Đạt Audio</span>
              <span className="admin-brand-subtitle">Quản trị hệ thống</span>
            </span>
          </Link>
          <button
            type="button"
            className="admin-mobile-close"
            onClick={() => setOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="admin-nav">
          {navSections.map((section) => (
            <div key={section.title}>
              <p className="admin-nav-section">{section.title}</p>
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = isAdminNavActive(pathname, href, ALL_NAV_HREFS)
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className={`admin-nav-item${active ? ' active' : ''}`}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <Link href="/" className="admin-nav-item">
            <ArrowUpRight size={16} aria-hidden="true" />
            <span>Về website công khai</span>
          </Link>
          <button type="button" onClick={logout} className="admin-nav-item">
            <LogOut size={16} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {open && (
        <button
          type="button"
          className="admin-backdrop"
          aria-label="Đóng menu"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="admin-main-wrap">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-toggle"
              onClick={() => setOpen(true)}
              aria-label="Mở menu"
              aria-expanded={open}
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <div className="admin-breadcrumb">
              <span className="admin-breadcrumb-root">Quản trị</span>
              <span className="admin-breadcrumb-sep" aria-hidden="true">/</span>
              <span className="admin-breadcrumb-current">{breadcrumbCurrent}</span>
            </div>
          </div>

          <div className="admin-topbar-right">
            <span className="badge badge-success admin-topbar-status-text">Hệ thống sẵn sàng</span>
            <Link href="/" className="btn btn-secondary btn-sm">
              <span>Xem website</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </header>

        <main className="admin-content">{children}</main>
      </div>
    </div>
  )
}
