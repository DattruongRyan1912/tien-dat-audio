'use client'

import Link from 'next/link'
import { MessageCircle, Phone, X } from 'lucide-react'
import { useState } from 'react'
import type { BusinessProfile } from '@/lib/business-profile'

export default function FloatingContact({ profile }: { profile: BusinessProfile }) {
  const [open, setOpen] = useState(false)
  const phone = profile.phone.replace(/\D/g, '')

  return (
    <div className="fixed bottom-5 right-4 z-40 flex flex-col items-end gap-2 md:bottom-8 md:right-7" aria-label="Liên hệ nhanh">
      {open && (
        <div id="quick-contact-options" className="sonic-quick-contact-panel sonic-panel grid gap-1 p-2" role="group" aria-label="Các kênh liên hệ">
          <a href={`tel:${phone}`} data-analytics-event="phone_click" className="flex min-h-10 items-center gap-3 px-3 text-xs font-bold uppercase tracking-[0.1em] text-slate-800 transition-colors hover:text-[#d32f2f]" aria-label={`Gọi ${profile.name}`}><Phone size={15} aria-hidden="true" /> Gọi điện</a>
          <a href={`https://zalo.me/${phone}`} data-analytics-event="zalo_click" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 px-3 text-xs font-bold uppercase tracking-[0.1em] text-slate-800 transition-colors hover:text-[#0068ff]" aria-label="Nhắn Zalo"><span aria-hidden="true" className="text-sm font-black text-[#0068ff]">Z</span> Zalo</a>
          <div><Link href="/contact" className="flex min-h-10 items-center gap-3 px-3 text-xs font-bold uppercase tracking-[0.1em] text-slate-800 transition-colors hover:text-[#d32f2f]" aria-label="Gửi yêu cầu tư vấn"><MessageCircle size={15} aria-hidden="true" /> Báo giá</Link></div>
        </div>
      )}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="quick-contact-options" aria-label={open ? 'Đóng liên hệ nhanh' : 'Mở liên hệ nhanh'} className="flex h-12 w-12 items-center justify-center rounded-full bg-[#d32f2f] text-white shadow-xl transition-transform hover:-translate-y-1 hover:bg-[#b71c1c]">
        {open ? <X size={18} aria-hidden="true" /> : <Phone size={17} aria-hidden="true" />}
      </button>
    </div>
  )
}
