'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, ExternalLink, FilePlus2, Pencil, RefreshCw, Rocket, Search } from 'lucide-react'
import AdminDialog from '@/components/admin/AdminDialog'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import type { ContentPost, PaginatedPosts, PostStatus } from '@/lib/content-types'
import type { SEOConfig } from '@/lib/seo-types'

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

export default function AdminPostsManager() {
  const toast = useAdminToast()
  const [posts, setPosts] = useState<ContentPost[]>([])
  const [config, setConfig] = useState<SEOConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<PostStatus | 'all'>('all')
  const [keywordId, setKeywordId] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [workingId, setWorkingId] = useState('')
  const [archiveTarget, setArchiveTarget] = useState<ContentPost | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const initialStatus = params.get('status')
    if (initialStatus && STATUSES.includes(initialStatus as PostStatus | 'all')) {
      setStatus(initialStatus as PostStatus | 'all')
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const [postsResponse, seoResponse] = await Promise.all([
        fetch('/api/admin/posts?limit=100'),
        fetch('/api/admin/seo/strategy'),
      ])
      const [postsResult, seoResult] = await Promise.all([
        postsResponse.json() as Promise<{ success?: boolean; data?: PaginatedPosts; message?: string }>,
        seoResponse.json() as Promise<{ success?: boolean; data?: SEOConfig; message?: string }>,
      ])
      if (!postsResponse.ok || !postsResult.data) throw new Error(postsResult.message || 'Không thể tải bài viết')
      if (!seoResponse.ok || !seoResult.data) throw new Error(seoResult.message || 'Không thể tải keyword map')
      setPosts(postsResult.data.items)
      setConfig(seoResult.data)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải CMS')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const visiblePosts = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('vi')
    return posts.filter((post) => {
      if (status !== 'all' && post.status !== status) return false
      if (keywordId && !post.keywordIds.includes(keywordId)) return false
      return !needle || [post.title, post.excerpt, post.category, ...post.tags].join(' ').toLocaleLowerCase('vi').includes(needle)
    })
  }, [keywordId, posts, search, status])

  async function mutate(post: ContentPost, action: 'publish' | 'archive') {
    setWorkingId(post.id)
    setErrorMessage('')
    try {
      const response = await fetch(`/api/admin/posts/${post.id}${action === 'publish' ? '/publish' : ''}`, {
        method: action === 'publish' ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: post.version }),
      })
      const result = (await response.json()) as { message?: string }
      if (!response.ok) throw new Error(result.message || 'Không thể cập nhật bài viết')
      toast.success(action === 'publish' ? `Đã xuất bản "${post.title}".` : `Đã lưu trữ "${post.title}".`)
      if (action === 'archive') setArchiveTarget(null)
      await load()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể cập nhật bài viết'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setWorkingId('')
    }
  }

  async function createFromKeyword() {
    if (!keywordId) return
    setWorkingId('keyword')
    try {
      const response = await fetch('/api/admin/posts/from-keyword', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywordId }),
      })
      const result = (await response.json()) as { data?: ContentPost; message?: string }
      if (response.ok && result.data) {
        window.location.href = `/admin/posts/${result.data.id}`
        return
      }
      throw new Error(result.message || 'Không thể tạo draft từ keyword')
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể tạo draft từ keyword'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setWorkingId('')
    }
  }

  const counts = useMemo(
    () => Object.fromEntries(STATUSES.slice(1).map((item) => [item, posts.filter((post) => post.status === item).length])),
    [posts],
  )

  return (
    <div className="min-w-0 pb-10">
      <header className="page-header">
        <div>
          <h1 className="page-title">Bài viết kiến thức</h1>
          <p className="page-subtitle">
            Quy trình ý tưởng, biên tập, duyệt, hẹn giờ và xuất bản có kiểm soát revision.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
          <Link href="/admin/posts/new" className="btn btn-primary">
            <FilePlus2 size={15} aria-hidden="true" />
            <span>Viết bài mới</span>
          </Link>
        </div>
      </header>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="tab-strip" role="group" aria-label="Lọc theo trạng thái bài viết">
        <button
          type="button"
          aria-pressed={status === 'all'}
          onClick={() => setStatus('all')}
          className={`tab-pill${status === 'all' ? ' active' : ''}`}
        >
          <span>Tất cả</span>
          <span className="tabular-nums">({posts.length})</span>
        </button>
        {STATUSES.slice(1).map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={status === item}
            onClick={() => setStatus(item)}
            className={`tab-pill${status === item ? ' active' : ''}`}
          >
            <span>{STATUS_LABELS[item as PostStatus]}</span>
            <span className="tabular-nums">({counts[item] || 0})</span>
          </button>
        ))}
      </div>

      <section className="filter-bar">
        <div className="field filter-grow">
          <label htmlFor="posts-search" className="field-label">Tìm kiếm</label>
          <div className="relative">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              id="posts-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="input input-with-icon"
              placeholder="Tìm tiêu đề, excerpt, tag..."
            />
          </div>
        </div>
        <div className="field filter-fixed">
          <label htmlFor="posts-status" className="field-label">Trạng thái</label>
          <select
            id="posts-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as PostStatus | 'all')}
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
          <label htmlFor="posts-keyword" className="field-label">Từ khóa chính</label>
          <select
            id="posts-keyword"
            value={keywordId}
            onChange={(event) => setKeywordId(event.target.value)}
            className="select"
          >
            <option value="">Mọi keyword</option>
            {config?.keywords.map((keyword) => (
              <option key={keyword.id} value={keyword.id}>
                {keyword.term}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={!keywordId || workingId === 'keyword'}
          onClick={() => void createFromKeyword()}
          className="btn btn-secondary"
        >
          <span>Tạo draft từ keyword</span>
        </button>
      </section>

      {loading ? (
        <div className="state-card">
          <p>Đang tải danh sách bài viết...</p>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="state-card">
          <h3>Không có bài viết phù hợp</h3>
          <p>Thử đổi bộ lọc hoặc tạo bài viết mới.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Bài viết</th>
                <th>Trạng thái</th>
                <th>Keyword chính</th>
                <th>Cập nhật</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visiblePosts.map((post) => {
                const keyword = config?.keywords.find((item) => item.id === post.primaryKeywordId)
                return (
                  <tr key={post.id}>
                    <td>
                      <p className="font-semibold text-[var(--text)]">{post.title}</p>
                      <p className="mono mt-0.5 line-clamp-1 text-xs text-[var(--muted)]">
                        /{post.slug} · v{post.version}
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
                    <td className="text-xs text-[var(--text-secondary)]">
                      {keyword?.term || 'Chưa gán'}
                    </td>
                    <td className="text-xs tabular-nums text-[var(--muted)]">
                      {new Date(post.updatedAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <Link
                          href={`/admin/posts/${post.id}`}
                          className="btn-icon"
                          aria-label={`Sửa ${post.title}`}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </Link>
                        {post.status === 'published' && (
                          <Link
                            href={`/kien-thuc/${post.slug}`}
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
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <AdminDialog
        open={Boolean(archiveTarget)}
        title="Lưu trữ bài viết?"
        description={
          archiveTarget
            ? `Đưa bài "${archiveTarget.title}" vào mục lưu trữ? Bạn vẫn có thể khôi phục sau.`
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
