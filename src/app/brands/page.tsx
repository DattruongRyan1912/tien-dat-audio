import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ChevronRight,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import SonicBrandCard from '@/components/sonic/SonicBrandCard'
import { getBrands, getProducts } from '@/lib/catalog'
import { partitionStockedBrands, type BrandSort } from '@/lib/brand-catalog'
import { getBusinessProfile, formatPhoneHref } from '@/lib/business-profile'
import { shouldNoFollowHref } from '@/lib/seo-crawl'
import { generateSEOMetadata } from '@/lib/seo'

export const metadata: Metadata = generateSEOMetadata({
  pagePath: '/brands',
  title: 'Thương hiệu âm thanh chính hãng — Tiến Đạt Audio',
  description:
    'Tiến Đạt Audio là đại lý ARF tại Quảng Ngãi: loa thùng, loa trầm, vang số và main công suất ARF chính hãng, nghe thử trực tiếp tại showroom.',
  keywords: [
    'thương hiệu âm thanh',
    'đại lý ARF Quảng Ngãi',
    'loa ARF chính hãng',
    'Tiến Đạt Audio',
  ],
})

type BrandsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function normalizeSort(value: string | undefined): BrandSort {
  return value === 'az' || value === 'country' ? value : 'all'
}

export default async function BrandsPage({ searchParams }: BrandsPageProps) {
  const [params, brands, products, profile] = await Promise.all([
    searchParams,
    getBrands(),
    getProducts(),
    getBusinessProfile(),
  ])

  const sort = normalizeSort(first(params.sort))
  const phoneHref = formatPhoneHref(profile.phone)

  const { stockedBrands, orderOnRequestBrands, totalStockedProducts } = partitionStockedBrands(brands, products, sort)
  const originCount = new Set(stockedBrands.map((brand) => brand.country).filter(Boolean)).size
  const featuredBrandId = stockedBrands.find((brand) => brand.featured)?.id || stockedBrands[0]?.id

  const sortHref = (value: BrandSort) => (value === 'all' ? '/brands' : `/brands?sort=${value}`)

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 pt-5 pb-20 md:pt-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-[#d32f2f] transition-colors">
            Trang chủ
          </Link>
          <ChevronRight size={14} className="text-slate-400" />
          <span className="font-semibold text-slate-700">Thương hiệu đối tác</span>
        </nav>

        {/* Hero Section */}
        <div className="mb-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#d32f2f]">
              <ShieldCheck size={14} /> 100% Chính Hãng — Đầy Đủ CO/CQ
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 md:text-5xl">
              Thương Hiệu Âm Thanh Tuyển Chọn
            </h1>
            <p className="mt-3 text-base text-slate-600 leading-relaxed">
              Tiến Đạt Audio là đại lý ARF tại Quảng Ngãi. Mỗi sản phẩm được bảo hành minh bạch, hỗ trợ kỹ thuật và cân chỉnh chuyên sâu tại Quảng Ngãi.
            </p>
          </div>

          {/* Quick Metrics */}
          <div className="flex gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:gap-6">
            <div className="text-center px-2">
              <span className="block text-2xl font-extrabold text-[#b71c1c] sm:text-3xl">
                {stockedBrands.length}
              </span>
              <span className="text-[11px] font-bold uppercase text-slate-600">Hãng sẵn hàng</span>
            </div>
            <div className="h-10 w-px bg-slate-200 my-auto" />
            <div className="text-center px-2">
              <span className="block text-2xl font-extrabold text-slate-900 sm:text-3xl">
                {totalStockedProducts}
              </span>
              <span className="text-[11px] font-bold uppercase text-slate-600">Thiết bị ARF</span>
            </div>
            <div className="h-10 w-px bg-slate-200 my-auto" />
            <div className="text-center px-2">
              <span className="block text-2xl font-extrabold text-[#0052cc] sm:text-3xl">
                {originCount}
              </span>
              <span className="text-[11px] font-bold uppercase text-slate-600">Xuất xứ</span>
            </div>
          </div>
        </div>

        {/* Sort & Filter Bar */}
        <div className="mb-8 flex flex-col gap-4 border-y border-slate-200/80 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Sắp xếp:
            </span>
            <div className="flex gap-2">
              {(
                [
                  ['all', 'Nổi bật'],
                  ['az', 'Tên A — Z'],
                  ['country', 'Theo Quốc gia'],
                ] as const
              ).map(([value, label]) => {
                const active = sort === value
                const href = sortHref(value)
                return (
                  <Link
                    key={value}
                    href={href}
                    rel={shouldNoFollowHref(href) ? 'nofollow' : undefined}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'bg-[#d32f2f] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </Link>
                )
              })}
            </div>
          </div>

          <p className="text-xs text-slate-600">
            Hiển thị <strong>{stockedBrands.length}</strong> thương hiệu đang có sẵn sản phẩm tại Showroom
          </p>
        </div>

        {/* Brands Grid (Stocked brands only — keeps ARF focused and avoids links to empty noindex pages) */}
        <div data-testid="stocked-brands-grid" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {stockedBrands.map((brand, index) => (
            <SonicBrandCard
              key={brand.id}
              brand={brand}
              index={index}
              productCount={brand.productCount}
              featured={index === 0 && sort === 'all' && brand.id === featuredBrandId}
            />
          ))}
        </div>

        {orderOnRequestBrands.length > 0 && (
          <section
            data-testid="non-stocked-brands-note"
            className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                  Thương hiệu khác (tư vấn đặt hàng qua Zalo)
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Showroom hiện tập trung sẵn hàng và phòng nghe thử cho dòng ARF chính hãng. Nếu cần phối ghép hoặc đặt hàng thêm các hãng khác, vui lòng nhắn Zalo để kiểm tra tình trạng kho.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {orderOnRequestBrands.map((brand) => (
                    <span
                      key={brand.id}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      {brand.name}
                    </span>
                  ))}
                </div>
              </div>
              <a
                href={`https://zalo.me/0934995657?text=${encodeURIComponent('Xin chào Tiến Đạt Audio! Tôi muốn hỏi tình trạng đặt hàng thiết bị ngoài dòng ARF có sẵn tại showroom.')}`}
                data-analytics-event="zalo_click"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0052cc] px-5 py-2.5 text-xs font-bold !text-white transition hover:bg-[#003d99]"
              >
                <MessageCircle size={15} />
                Hỏi đặt hàng qua Zalo
              </a>
            </div>
          </section>
        )}

        {/* Bottom Consultation Banner */}
        <div className="mt-16 rounded-3xl bg-slate-900 p-8 text-white shadow-xl md:p-12">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-3 py-1 text-xs font-bold uppercase tracking-widest text-red-300">
                <Sparkles size={14} /> Tư vấn chuyên gia
              </span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
                Bạn chưa biết cấu hình ARF nào phù hợp diện tích phòng?
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Liên hệ ngay với kỹ thuật viên của Tiến Đạt Audio để được nghe thử, so sánh trực tiếp các mẫu ARF đang có tại showroom và nhận báo giá trọn gói qua Zalo.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:flex-col">
              <a
                href={phoneHref}
                data-analytics-event="phone_click"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#b71c1c] px-6 py-3.5 text-center text-sm font-bold !text-white shadow-md transition hover:bg-[#991b1b]"
              >
                <Phone size={16} />
                Hotline: {profile.phone}
              </a>
              <a
                href="https://zalo.me/0934995657"
                data-analytics-event="zalo_click"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0052cc] px-6 py-3.5 text-center text-sm font-bold !text-white shadow-md transition hover:bg-[#003d99]"
              >
                <MessageCircle size={16} />
                Chat Zalo Báo Giá
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
