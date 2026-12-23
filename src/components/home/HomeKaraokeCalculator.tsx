'use client'

import { useState } from 'react'
import { Calculator, CheckCircle2, MessageCircle, Phone } from 'lucide-react'
import {
  buildCalculatorZaloHref,
  buildKaraokeRecommendation,
  type KaraokeBudgetTier,
  type KaraokeGenre,
  type KaraokeRoomSize,
} from '@/lib/karaoke-calculator'

export default function HomeKaraokeCalculator() {
  const [room, setRoom] = useState<KaraokeRoomSize>('medium')
  const [budget, setBudget] = useState<KaraokeBudgetTier>('mid')
  const [genre, setGenre] = useState<KaraokeGenre>('family')

  const rec = buildKaraokeRecommendation(room, budget, genre)
  const zaloHref = buildCalculatorZaloHref(room, budget, genre, rec)

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-10">
      <div className="flex flex-col items-center text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3.5 py-1 text-xs font-bold text-[#d32f2f] uppercase tracking-wider">
          <Calculator size={14} /> Công cụ tính toán nhanh
        </span>
        <h2 className="mt-3 text-2xl font-black tracking-tight text-slate-900 md:text-3xl">
          Dự Toán Dàn Karaoke Gia Đình (Trong 10 Giây)
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
          Chọn diện tích phòng khách và mức đầu tư dự kiến để nhận cấu hình chuẩn âm học tối ưu chi phí nhất.
        </p>
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-3">
        {/* Step 1 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <label htmlFor="calculator-room" className="block text-xs font-bold uppercase tracking-wider text-slate-800">
            1. Diện tích phòng khách
          </label>
          <select
            id="calculator-room"
            name="calculator-room"
            aria-label="1. Diện tích phòng khách"
            value={room}
            onChange={(e) => setRoom(e.target.value as 'small' | 'medium' | 'large')}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-[#d32f2f] focus:ring-1 focus:ring-[#d32f2f]"
          >
            <option value="small">Dưới 20m² (Phòng nhỏ / Chung cư)</option>
            <option value="medium">20m² - 35m² (Nhà ống phổ biến)</option>
            <option value="large">Trên 35m² (Phòng lớn / Biệt thự)</option>
          </select>
        </div>

        {/* Step 2 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <label htmlFor="calculator-budget" className="block text-xs font-bold uppercase tracking-wider text-slate-800">
            2. Ngân sách dự kiến
          </label>
          <select
            id="calculator-budget"
            name="calculator-budget"
            aria-label="2. Ngân sách dự kiến"
            value={budget}
            onChange={(e) => setBudget(e.target.value as 'eco' | 'mid' | 'vip')}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-[#d32f2f] focus:ring-1 focus:ring-[#d32f2f]"
          >
            <option value="eco">Tiết kiệm (Phối ghép gọn)</option>
            <option value="mid">Phổ thông (Bán chạy, hát hay)</option>
            <option value="vip">Cao cấp (Phòng rộng / Cafe)</option>
          </select>
        </div>

        {/* Step 3 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <label htmlFor="calculator-genre" className="block text-xs font-bold uppercase tracking-wider text-slate-800">
            3. Gu âm nhạc chính
          </label>
          <select
            id="calculator-genre"
            name="calculator-genre"
            aria-label="3. Gu âm nhạc chính"
            value={genre}
            onChange={(e) => setGenre(e.target.value as 'family' | 'remix' | 'all')}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-[#d32f2f] focus:ring-1 focus:ring-[#d32f2f]"
          >
            <option value="family">Hát karaoke gia đình, Bolero nhẹ nhàng</option>
            <option value="remix">Nhạc Remix, Dance sôi động (Cần Bass mạnh)</option>
            <option value="all">Đa năng (Nghe nhạc vàng + Hát cuối tuần)</option>
          </select>
        </div>
      </div>

      {/* Result Card */}
      <div className="mt-6 rounded-xl border-2 border-red-200 bg-red-50/40 p-6 md:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#b71c1c]">
              Gợi ý cấu hình ARF phù hợp:
            </span>
            <h3 className="mt-1 text-xl font-black text-slate-900 md:text-2xl">
              {rec.title}
            </h3>
            <p className="mt-1 text-base font-black text-[#b71c1c]">
              {rec.quoteLabel}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a
              href="tel:0934995657"
              data-analytics-event="phone_click"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#b71c1c] px-4 py-2.5 text-xs font-bold !text-white shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-[#991b1b]"
            >
              <Phone size={14} /> Gọi tư vấn cấu hình
            </a>
            <a
              href={zaloHref}
              data-analytics-event="zalo_click"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0052cc] px-4 py-2.5 text-xs font-bold !text-white shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-[#003d99]"
            >
              <MessageCircle size={14} /> Nhận báo giá cấu hình này qua Zalo
            </a>
          </div>
        </div>

        <div className="mt-6 grid gap-2 border-t border-red-100 pt-4 sm:grid-cols-2">
          {rec.specs.map((spec, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-slate-700">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" />
              <span>{spec}</span>
            </div>
          ))}
        </div>

        <p className="mt-4 rounded-lg bg-white p-3 text-xs italic text-slate-600 border border-slate-200">
          💡 <strong>Lời khuyên từ kỹ thuật viên:</strong> {rec.advice}
        </p>
      </div>
    </div>
  )
}
