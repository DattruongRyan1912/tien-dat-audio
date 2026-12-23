import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, MapPin, MessageCircle, Phone } from 'lucide-react'
import MarkdownContent from './MarkdownContent'
import ArticleMeta from './ArticleMeta'
import ArticleHashNavigation from './ArticleHashNavigation'
import SonicProductCard from '@/components/sonic/SonicProductCard'
import SonicReveal from '@/components/sonic/SonicReveal'
import { formatPhoneDisplay, formatPhoneHref, type BusinessProfile } from '@/lib/business-profile'
import type { ContentPost } from '@/lib/content-types'
import type { Product } from '@/lib/data'
import { extractMarkdownHeadings } from '@/lib/markdown'
import ContentViewTracker from '@/components/analytics/ContentViewTracker'

function absoluteUrl(value: string, baseUrl: string) {
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  return `${baseUrl}${value.startsWith('/') ? value : `/${value}`}`
}

export default function PublicArticle({
  post,
  relatedPosts,
  relatedProducts,
  profile,
  preview = false,
}: {
  post: ContentPost
  relatedPosts: ContentPost[]
  relatedProducts: Product[]
  profile: BusinessProfile
  preview?: boolean
}) {
  const headings = extractMarkdownHeadings(post.bodyMarkdown)
  const quickH2Links = headings.filter((heading) => heading.depth === 2).slice(0, 3)
  const publishedAt = post.publishedAt || post.scheduledAt || post.createdAt
  const baseUrl = profile.siteUrl.replace(/\/$/, '')
  const articleUrl = `${baseUrl}/kien-thuc/${post.slug}`
  const phoneDigits = profile.phone.replace(/\D/g, '') || '0934995657'
  const phoneHref = formatPhoneHref(profile.phone)
  const phoneDisplay = formatPhoneDisplay(profile.phone)
  const zaloHref = `https://zalo.me/${phoneDigits}?text=${encodeURIComponent(
    `Xin chào ${profile.name}! Tôi đang đọc bài "${post.title}". Nhờ tư vấn cấu hình ARF phù hợp theo diện tích phòng (m²) và báo giá lắp đặt tận nơi giúp tôi.`,
  )}`
  const contactHref = `/contact?article=${encodeURIComponent(post.id)}`

  const graph: Record<string, unknown>[] = [
    {
      '@type': ['Article', 'BlogPosting'],
      '@id': `${articleUrl}#article`,
      headline: post.title,
      description: post.excerpt,
      image: absoluteUrl(post.seo.ogImage || post.featuredImage || profile.logo, baseUrl),
      datePublished: publishedAt,
      dateModified: post.updatedAt,
      author: { '@type': 'Person', name: post.author },
      ...(post.reviewer ? { reviewedBy: { '@type': 'Person', name: post.reviewer } } : {}),
      publisher: { '@id': `${baseUrl}#business` },
      mainEntityOfPage: articleUrl,
      keywords: post.tags.join(', '),
      articleSection: post.category,
      inLanguage: 'vi-VN',
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: baseUrl },
        { '@type': 'ListItem', position: 2, name: 'Kiến thức', item: `${baseUrl}/kien-thuc` },
        { '@type': 'ListItem', position: 3, name: post.title, item: articleUrl },
      ],
    },
  ]
  if (post.faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: post.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    })
  }

  return <div className="sonic-page article-page pt-5 md:pt-8">
    {!preview && <ContentViewTracker type="article" id={post.id} />}
    <ArticleHashNavigation />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }) }} />
    {preview && <div className="fixed inset-x-0 top-16 z-30 border-y border-amber-300/30 bg-amber-300 px-4 py-2 text-center text-xs font-bold uppercase tracking-[0.14em] text-[#080808]">Preview admin · {post.status} · version {post.version}</div>}
    <article className={`article-container pb-20 md:pb-28 ${preview ? 'pt-12' : ''}`}>
      <SonicReveal><div className="article-flow-anchor"><Link href="/kien-thuc" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 transition-colors hover:text-[#b71c1c]"><ArrowLeft size={14} aria-hidden="true" /> Quay lại chuyên mục Kiến thức</Link></div></SonicReveal>
      <header className="article-flow-anchor article-header mt-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl lg:text-5xl">{post.title}</h1>
        <ArticleMeta author={post.author} publishedAt={publishedAt} readingTime={post.readingTime} bodyMarkdown={post.bodyMarkdown} />
        <p className="mt-6 text-base leading-relaxed text-slate-600 md:text-lg">{post.excerpt}</p>
      </header>

      <section
        data-testid="article-quick-summary"
        aria-label="Tóm tắt nhanh và liên hệ tư vấn"
        className="article-flow-anchor mt-6 min-w-0 rounded-md border border-slate-200 border-l-4 border-l-[#b71c1c] bg-white p-5 shadow-2xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#b71c1c]">Tóm tắt nhanh &amp; Tư vấn tại Quảng Ngãi</p>
          <p className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-600">
            <MapPin size={13} aria-hidden="true" className="shrink-0 text-[#b71c1c]" />
            <span className="min-w-0 break-words">{profile.address.formatted}</span>
          </p>
        </div>

        {quickH2Links.length > 0 && (
          <div className="mt-3.5 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600">Nội dung chính trong bài:</p>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {quickH2Links.map((heading) => (
                <li key={heading.id} className="min-w-0">
                  <a
                    href={`#user-content-${heading.id}`}
                    className="block truncate rounded-sm border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#b71c1c] hover:text-[#b71c1c]"
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap">
          <a
            href={zaloHref}
            target="_blank"
            rel="noopener noreferrer"
            data-analytics-event="zalo_click"
            data-post-id={post.id}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#0052cc] px-4 py-2.5 text-xs font-bold !text-white transition-colors hover:bg-[#003d99]"
          >
            <MessageCircle size={14} aria-hidden="true" />
            <span>Chat Zalo tư vấn cấu hình</span>
          </a>
          <Link
            href="/products"
            data-analytics-event="article_cta"
            data-post-id={post.id}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-colors hover:border-[#b71c1c] hover:text-[#b71c1c]"
          >
            <span>Xem thiết bị chính hãng</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <Link
            href="/combos"
            data-analytics-event="article_cta"
            data-post-id={post.id}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-colors hover:border-[#b71c1c] hover:text-[#b71c1c]"
          >
            <span>Xem dàn karaoke trọn gói</span>
          </Link>
          <a
            href={phoneHref}
            data-analytics-event="phone_click"
            data-post-id={post.id}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-colors hover:border-[#b71c1c] hover:text-[#b71c1c]"
          >
            <Phone size={14} aria-hidden="true" />
            <span>Gọi kỹ thuật {phoneDisplay}</span>
          </a>
        </div>
      </section>

      {post.featuredImage && <SonicReveal direction="scale"><div className="article-flow-anchor article-media relative mt-10 aspect-[2/1] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm"><Image src={post.featuredImage} alt={post.title} fill priority sizes="(min-width: 1200px) 1000px, 100vw" className="object-cover" /></div></SonicReveal>}
      <div className={`article-content-grid ${headings.length > 1 ? '' : 'article-content-grid--without-toc'} mt-10`}>
        {headings.length > 1 && <div className="article-toc-reveal"><aside className="article-toc rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"><p className="text-xs font-bold uppercase tracking-wider text-slate-600">Mục lục bài viết</p><nav className="mt-4 grid gap-2 border-l-2 border-slate-200 pl-3">{headings.map((heading) => <a key={heading.id} href={`#user-content-${heading.id}`} className={`text-xs leading-5 text-slate-600 transition-colors hover:text-[#b71c1c] ${heading.depth === 3 ? 'pl-2' : 'font-medium'}`}>{heading.text}</a>)}</nav></aside></div>}
        <div className="article-body min-w-0">
          <MarkdownContent markdown={post.bodyMarkdown} />
          <div data-testid="article-bottom-cta" className="mt-14 rounded-md border border-red-200 bg-red-50/70 p-6 md:p-8">
            <p className="text-xs font-bold uppercase tracking-wider text-[#b71c1c]">Showroom {profile.name} · Quảng Ngãi</p>
            <h3 className="mt-2 text-lg font-bold text-slate-900 md:text-xl">Cần tư vấn trực tiếp theo không gian của bạn?</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">Gửi diện tích phòng (m²) và nhu cầu hát/nghe qua Zalo để kỹ thuật tại {profile.address.formatted} gợi ý cấu hình ARF phù hợp và báo giá lắp đặt tận nơi.</p>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
              <Link
                href={contactHref}
                rel="nofollow"
                data-analytics-event="article_cta"
                data-post-id={post.id}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#b71c1c] px-5 py-3 text-xs font-bold !text-white shadow-sm transition hover:bg-[#991b1b]"
              >
                <span>Đặt lịch nghe thử showroom</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              <a
                href={zaloHref}
                target="_blank"
                rel="noopener noreferrer"
                data-analytics-event="zalo_click"
                data-post-id={post.id}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#0052cc] px-5 py-3 text-xs font-bold !text-white shadow-sm transition hover:bg-[#003d99]"
              >
                <MessageCircle size={15} aria-hidden="true" />
                <span>Chat Zalo tư vấn cấu hình</span>
              </a>
              <Link
                href="/combos"
                data-analytics-event="article_cta"
                data-post-id={post.id}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-3 text-xs font-bold text-slate-900 transition hover:border-[#b71c1c] hover:text-[#b71c1c]"
              >
                <span>Xem dàn karaoke trọn gói</span>
              </Link>
              <Link
                href="/products"
                data-analytics-event="article_cta"
                data-post-id={post.id}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-3 text-xs font-bold text-slate-900 transition hover:border-[#b71c1c] hover:text-[#b71c1c]"
              >
                <span>Xem thiết bị chính hãng</span>
              </Link>
            </div>
          </div>
          {post.gallery.length > 0 && <section className="article-gallery mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2">{post.gallery.map((image) => <div key={image} className="relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-sm"><Image src={image} alt={`Hình minh họa cho ${post.title}`} fill sizes="(min-width: 640px) 50vw, 100vw" className="object-cover" /></div>)}</section>}
          {post.faqs.length > 0 && <section className="article-faq mt-14 border-t border-slate-200 pt-8"><p className="text-xs font-bold uppercase tracking-wider text-[#b71c1c]">Hỏi đáp liên quan</p><div className="mt-4 space-y-3">{post.faqs.map((faq) => <details key={faq.id} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-2xs open:ring-1 open:ring-red-200"><summary className="cursor-pointer list-none font-bold text-slate-900 transition-colors group-hover:text-[#b71c1c]">{faq.question}</summary><p className="mt-3 text-sm leading-relaxed text-slate-600">{faq.answer}</p></details>)}</div></section>}
        </div>
      </div>
    </article>
    {relatedProducts.length > 0 && <SonicReveal><section className="border-t border-slate-200 bg-white py-14 md:py-16"><div className="article-container"><p className="text-xs font-black uppercase tracking-wider text-[#b71c1c]">Thiết bị liên quan</p><div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">{relatedProducts.map((product) => <SonicProductCard key={product.id} product={product} />)}</div></div></section></SonicReveal>}
    {relatedPosts.length > 0 && <section className="border-t border-slate-200 bg-[#f8fafc] py-14 md:py-16"><div className="article-container"><p className="text-xs font-black uppercase tracking-wider text-[#b71c1c]">Đọc tiếp</p><div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">{relatedPosts.map((item) => <Link key={item.id} href={`/kien-thuc/${item.slug}`} className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-red-200 hover:shadow-md"><p className="text-[11px] font-bold uppercase text-[#b71c1c]">{item.category}</p><h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 group-hover:text-[#b71c1c]">{item.title}</h2><p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{item.excerpt}</p></Link>)}</div></div></section>}
  </div>
}
