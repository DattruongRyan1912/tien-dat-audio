'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, ExternalLink, FilePlus2, Pencil, RefreshCw, Rocket, Search } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import type { PostStatus } from '@/lib/content-types'
import type { PaginatedSocialPosts, SocialPost } from '@/modules/social/domain/types'
import { SOCIAL_CATEGORIES } from '@/modules/social/domain/types'

const STATUSES: Array<PostStatus | 'all'> = ['all', 'idea', 'draft', 'review', 'scheduled', 'published', 'archived']
const STATUS_LABELS: Record<PostStatus, string> = {
  idea: 'Ý tưởng',
  draft: 'Bản nháp',
  review: 'Chờ duyệt',
  scheduled: 'Đã hẹn giờ',
  published: 'Đã xuất bản',
  archived: 'Lưu trữ',
}

function statusBadgeClass(status: PostStatus) {
  if (status === 'published') return 'badge-success'
  if (status === 'review' || status === 'scheduled') return 'badge-warning'
  if (status === 'draft') return 'badge-accent'
  return ''
}

type ApiResult = { success?: boolean; data?: PaginatedSocialPosts; message?: string }

export default function AdminSocialPostsManager() {
  const toast = useAdminToast()
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<PostStatus | 'all'>('all')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [limit, setLimit] = useState(30)
  const [errorMessage, setErrorMessage] = useState('')
  const [workingId, setWorkingId] = useState('')
  const [archiveTarget, setArchiveTarget] = useState<SocialPost | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const params = new URLSearchParams({ limit: String(limit), page: String(page) })
      if (search.trim()) params.set('search', search.trim())
      if (status !== 'all') params.set('status', status)
      if (category) params.set('category', category)
      const response = await fetch(`/api/admin/social-posts?${params.toString()}`)
      const result = (await response.json()) as ApiResult
      if (!response.ok || !result.data) throw new Error(result.message || 'Không thể tải Góc Audio')
      setPosts(result.data.items)
      setTotal(result.data.total)
      setLimit(result.data.limit)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải Góc Audio')
    } finally {
      setLoading(false)
    }
  }, [category, limit, page, search, status])

  useEffect(() => {
    void load()
  }, [load])

  const counts = useMemo(
    () => Object.fromEntries(STATUSES.slice(1).map((item) => [item, posts.filter((post) => post.status === item).length])),
    [posts],
  )

  async function mutate(post: SocialPost, action: 'publish' | 'archive') {
    setWorkingId(post.id)
    setErrorMessage('')
    try {
      const response = await fetch(`/api/admin/social-posts/${post.id}${action === 'publish' ? '/publish' : ''}`, {
        method: action === 'publish' ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: post.version }),
      })
      const result = (await response.json()) as { message?: string }
      if (!response.ok) throw new Error(result.message || 'Không thể cập nhật Social Post')
      toast.success(action === 'publish' ? `Đã xuất bản "${post.title}".` : `Đã lưu trữ "${post.title}".`)
      if (action === 'archive') setArchiveTarget(null)
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể cập nhật Social Post'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setWorkingId('')
    }
  }

  return (
    <div className="min-w-0 pb-10">
      <header className="page-header">
        <div>
          <h1 className="page-title">Góc Audio</h1>
          <p className="page-subtitle">
            Tạo bài native, nhúng Facebook, gắn media và sản phẩm trước khi phân phối lên website.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
          <Link href="/admin/social-posts/new" className="btn btn-primary">
            <FilePlus2 size={15} aria-hidden="true" />
            <span>Tạo Social Post</span>
          </Link>
        </div>
      </header>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="tab-strip" role="group" aria-label="Lọc theo trạng thái bài Góc Audio">
        <button
          type="button"
          aria-pressed={status === 'all'}
          onClick={() => {
            setStatus('all')
            setPage(1)
          }}
          className={`tab-pill${status === 'all' ? ' active' : ''}`}
        >
          <span>Tất cả</span>
          <span className="tabular-nums">({total})</span>
        </button>
        {STATUSES.slice(1).map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={status === item}
            onClick={() => {
              setStatus(item)
              setPage(1)
            }}
            className={`tab-pill${status === item ? ' active' : ''}`}
          >
            <span>{STATUS_LABELS[item as PostStatus]}</span>
            <span className="tabular-nums">({counts[item] || 0})</span>
          </button>
        ))}
      </div>

      <section className="filter-bar">
        <div className="field filter-grow">
          <label htmlFor="social-search" className="field-label">Tìm kiếm</label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              id="social-search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              className="input input-with-icon"
              placeholder="Tìm tiêu đề, nội dung, tag..."
            />
          </div>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="social-status" className="field-label">Trạng thái</label>
          <select
            id="social-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as PostStatus | 'all')
              setPage(1)
            }}
            className="select"
          >
            <option value="all">Mọi trạng thái</option>
            {STATUSES.slice(1).map((item) => (
              <option key={item} value={item}>
                {STATUS_LABELS[item as PostStatus]}
              </option>
            ))}
          </select>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="social-category" className="field-label">Danh mục</label>
          <select
            id="social-category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value)
              setPage(1)
            }}
            className="select"
          >
            <option value="">Mọi danh mục</option>
            {SOCIAL_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={() => void load()} className="btn btn-secondary">
          <span>Lọc</span>
        </button>
      </section>

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách Góc Audio...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="state-card">
          <h3>Chưa có Social Post phù hợp</h3>
          <p>Tạo bài viết đầu tiên để chia sẻ dự án và kinh nghiệm thực tế.</p>
          <Link href="/admin/social-posts/new" className="btn btn-primary">
            <FilePlus2 size={15} aria-hidden="true" />
            <span>Tạo bài đầu tiên</span>
          </Link>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Social Post</th>
                <th>Trạng thái</th>
                <th>Danh mục</th>
                <th>Cập nhật</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id}>
                  <td>
                    <p className="font-semibold text-[var(--text)]">{post.title}</p>
                    <p className="mono mt-0.5 line-clamp-1 text-xs text-[var(--muted)]">
                      /{post.slug} · {post.postType === 'facebook_embed' ? 'Facebook Embed' : 'Native'} ·{' '}
                      {post.media.length} media
                    </p>
                  </td>
                  <td>
                    <span className={`badge ${statusBadgeClass(post.status)}`}>
                      {STATUS_LABELS[post.status]}
                    </span>
                    {post.scheduledAt && (
                      <p className="mt-1 text-xs tabular-nums text-[var(--muted)]">
                        {new Date(post.scheduledAt).toLocaleString('vi-VN')}
                      </p>
                    )}
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]">{post.category}</td>
                  <td className="text-xs tabular-nums text-[var(--muted)]">
                    {new Date(post.updatedAt).toLocaleDateString('vi-VN')}
                  </td>
                  <td className="text-right">
                    <div className="row-actions">
                      <Link
                        href={`/admin/social-posts/${post.id}`}
                        className="btn-icon"
                        aria-label={`Sửa ${post.title}`}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </Link>
                      {post.status === 'published' && (
                        <Link
                          href={`/bai-viet/${post.slug}`}
                          prefetch={false}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-icon"
                          aria-label={`Xem ${post.title}`}
                        >
                          <ExternalLink size={15} aria-hidden="true" />
                        </Link>
                      )}
                      {!['published', 'archived'].includes(post.status) && (
                        <button
                          type="button"
                          disabled={workingId === post.id}
                          onClick={() => void mutate(post, 'publish')}
                          className="btn-icon"
                          aria-label={`Xuất bản ${post.title}`}
                        >
                          <Rocket size={15} aria-hidden="true" />
                        </button>
                      )}
                      {post.status !== 'archived' && (
                        <button
                          type="button"
                          disabled={workingId === post.id}
                          onClick={() => setArchiveTarget(post)}
                          className="btn-icon btn-icon-danger"
                          aria-label={`Lưu trữ ${post.title}`}
                        >
                          <Archive size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {total > limit && (
            <div className="pagination-bar">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="btn btn-secondary btn-sm"
              >
                Trang trước
              </button>
              <span className="text-xs font-semibold tabular-nums text-[var(--muted)]">
                Trang {page} / {Math.ceil(total / limit)}
              </span>
              <button
                type="button"
                disabled={page >= Math.ceil(total / limit) || loading}
                onClick={() => setPage((current) => current + 1)}
                className="btn btn-secondary btn-sm"
              >
                Trang sau
              </button>
            </div>
          )}
        </div>
      )}

      <AdminDialog
        open={Boolean(archiveTarget)}
        title="Lưu trữ Social Post?"
        description={
          archiveTarget
            ? `Đưa "${archiveTarget.title}" vào mục lưu trữ?`
            : undefined
        }
        tone="danger"
        confirmLabel="Lưu trữ"
        cancelLabel="Hủy"
        busy={Boolean(archiveTarget && workingId === archiveTarget.id)}
        onConfirm={() => archiveTarget && void mutate(archiveTarget, 'archive')}
        onClose={() => setArchiveTarget(null)}
      />
    </div>
  )
}
