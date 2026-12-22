'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Menu, Phone, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const navItems = [
  { label: '🔥 Dàn Karaoke Bán Chạy', href: '/combos' },
  { label: 'Loa Karaoke & Nghe Nhạc', href: '/products?category=loa-thung' },
  { label: 'Vang Số Chống Hú', href: '/products?category=vang-so' },
  { label: 'Cục Đẩy Công Suất', href: '/products?category=main-cong-suat' },
  { label: 'Loa Sub Siêu Trầm', href: '/products?category=loa-tram' },
  { label: 'Kiến Thức & Căn Chỉnh', href: '/kien-thuc' },
  ...(process.env.NEXT_PUBLIC_SOCIAL_HUB_ENABLED !== 'false' ? [{ label: 'Công Trình Thực Tế', href: '/bai-viet' }] : []),
]

export default function SonicHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const mobileSearchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (mobileSearchOpen) mobileSearchInputRef.current?.focus()
    if (!mobileSearchOpen && !mobileMenuOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileSearchOpen(false)
        setMobileMenuOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileSearchOpen, mobileMenuOpen])

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = searchQuery.trim()
    if (!trimmed) return
    setMobileMenuOpen(false)
    setMobileSearchOpen(false)
    router.push(`/tim-kiem?q=${encodeURIComponent(trimmed)}`)
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b-2 border-[#d32f2f] bg-white shadow-sm">
      {/* 1. Top Announcement Bar */}
      <div className="hidden sm:block bg-[#0f172a] py-1.5 text-xs text-[#cbd5e1]">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-3 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[11px] sm:text-xs">
            <span className="min-w-0">📍 Showroom: <strong className="text-white">264 Phan Đình Phùng, Phường Cẩm Thành, Quảng Ngãi</strong></span>
            <span className="hidden text-white/30 sm:inline">|</span>
            <span className="hidden sm:inline">🚚 <strong className="text-white">Miễn phí lắp đặt tận nhà</strong> bán kính 30km (Bình Sơn, Tư Nghĩa, Mộ Đức...)</span>
          </div>
          <div className="min-w-0 text-[11px] sm:text-xs">
            <span>📞 Hotline Kỹ Thuật: <a href="tel:0934995657" data-analytics-event="phone_click" className="font-bold text-[#f59e0b] hover:underline">0934 995 657</a> (24/7)</span>
          </div>
        </div>
      </div>

      {/* 2. Main Header Bar */}
      <div className="mx-auto max-w-[1240px] px-3 py-2 sm:px-4 sm:py-3">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo */}
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none sm:gap-3" aria-label="Tiến Đạt Audio - Trang chủ">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#d32f2f] text-base font-black text-white shadow-md shadow-[#d32f2f]/30 sm:h-11 sm:w-11 sm:text-xl">
              TĐ
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-black uppercase tracking-tight text-slate-900 sm:text-xl">
                Tiến Đạt Audio
              </span>
              <span className="block truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
                Âm Thanh & Dàn Karaoke Quảng Ngãi
              </span>
            </div>
          </Link>

          {/* Search Box (Desktop & Tablet) */}
          <form onSubmit={handleSearch} className="hidden flex-1 max-w-[480px] lg:flex">
            <div className="flex w-full overflow-hidden rounded-md border-2 border-[#d32f2f] bg-white">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm dàn karaoke gia đình, vang số, loa sub, micro..."
                aria-label="Tìm kiếm sản phẩm"
                className="min-w-0 flex-1 px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 outline-none"
              />
              <button
                type="submit"
                aria-label="Tìm kiếm"
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#d32f2f] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b71c1c]"
              >
                <Search size={15} />
                <span>Tìm Kiếm</span>
              </button>
            </div>
          </form>

          {/* Hotline & Action Buttons */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <a
              href="tel:0934995657"
              aria-label="Gọi tư vấn báo giá 0934 995 657"
              data-analytics-event="phone_click"
              className="hidden sm:flex items-center gap-2.5 rounded-full border border-[#ffcdd2] bg-[#ffebee] p-1 transition-transform hover:scale-105 sm:px-3.5 sm:py-1.5"
            >
              <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#d32f2f] text-white">
                <span aria-hidden="true" className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#d32f2f] opacity-75"></span>
                <Phone size={15} aria-hidden="true" className="relative z-10" />
              </div>
              <div className="hidden text-left leading-tight sm:block">
                <span className="block text-[10px] text-slate-600">Tư vấn báo giá</span>
                <strong className="block text-sm font-black text-[#b71c1c] sm:text-base">0934.995.657</strong>
              </div>
            </a>

            {/* Mobile Search Toggle */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false)
                setMobileSearchOpen((open) => !open)
              }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label={mobileSearchOpen ? 'Đóng tìm kiếm' : 'Mở tìm kiếm'}
              aria-expanded={mobileSearchOpen}
              aria-controls="mobile-header-search"
            >
              {mobileSearchOpen ? <X size={20} /> : <Search size={19} />}
            </button>

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen(false)
                setMobileMenuOpen((open) => !open)
              }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Search Input (collapsible to save sticky viewport height) */}
        {mobileSearchOpen && (
          <form id="mobile-header-search" onSubmit={handleSearch} className="mt-2 flex lg:hidden">
            <div className="flex w-full overflow-hidden rounded-md border-2 border-[#d32f2f] bg-white">
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm loa, vang số, dàn karaoke..."
                aria-label="Tìm kiếm sản phẩm trên di động"
                className="w-full px-3 py-2 text-base text-slate-800 placeholder-slate-400 outline-none"
              />
              <button
                type="submit"
                aria-label="Tìm kiếm"
                className="flex items-center justify-center bg-[#d32f2f] px-4 py-2 text-xs font-bold text-white hover:bg-[#b71c1c]"
              >
                <Search size={16} />
                <span className="sr-only">Tìm kiếm</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 3. Main Navigation Bar */}
      <div className="hidden border-t border-slate-100 bg-white lg:block">
        <div className="mx-auto max-w-[1240px] px-4">
          <nav className="flex items-center gap-1 overflow-x-auto py-1 text-sm font-semibold whitespace-nowrap">
            {navItems.map((item) => {
              const active = pathname === item.href
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#ffebee] text-[#b71c1c]'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-[#b71c1c]'
                  }`}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        </div>
      </div>

      {/* 4. Mobile Slide-down Menu */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-200 bg-white p-4 shadow-xl lg:hidden">
          <nav className="grid gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-xs font-bold text-slate-800 hover:bg-[#ffebee] hover:text-[#b71c1c]"
              >
                {item.label}
              </Link>
            ))}
            <a
              href="https://zalo.me/0934995657"
              data-analytics-event="zalo_click"
              target="_blank"
              rel="noreferrer"
              className="mt-2 flex items-center justify-center gap-2 rounded-md bg-[#0068ff] py-2.5 text-xs font-bold text-white shadow"
            >
              Chat Zalo Báo Giá Ngay
            </a>
            <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <p>📍 <strong className="text-slate-900">264 Phan Đình Phùng, Phường Cẩm Thành, Quảng Ngãi</strong></p>
              <p>🚚 Miễn phí lắp đặt tận nhà bán kính 30km · Mở cửa 08:00 – 21:00</p>
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
