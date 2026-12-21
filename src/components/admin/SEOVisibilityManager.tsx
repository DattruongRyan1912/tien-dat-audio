'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Globe2, Link2, MapPin, Pencil, Plus, RefreshCw, Save, Target, Trash2 } from 'lucide-react'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import type { BusinessProfile } from '@/lib/business-profile'
import type { SEOConfig, SEOFAQ, SEOKeyword, SEOKeywordIntent, SEOKeywordPriority } from '@/lib/seo-types'

type KeywordDraft = Omit<SEOKeyword, 'id' | 'updatedAt'>
type SEOInsights = {
  uncoveredKeywords: Array<{ keyword: SEOKeyword; state: string; postIds: string[] }>
  cannibalizedKeywords: Array<{ keyword: SEOKeyword; publishedPostIds: string[] }>
  orphanPosts: Array<{ id: string; title: string; slug: string }>
}

const emptyKeywordDraft: KeywordDraft = {
  term: '',
  intent: 'informational',
  targetPage: '/kien-thuc',
  cluster: 'general',
  priority: 'medium',
  notes: '',
  brief: { audience: '', angle: '', questions: [], secondaryTerms: [], callToAction: '' },
  isActive: true,
}

const emptyFAQDraft: Omit<SEOFAQ, 'id'> = { question: '', answer: '' }

function splitList(value: string) {
  return value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean)
}

export default function SEOVisibilityManager() {
  const toast = useAdminToast()
  const [config, setConfig] = useState<SEOConfig | null>(null)
  const [profile, setProfile] = useState<BusinessProfile | null>(null)
  const [insights, setInsights] = useState<SEOInsights | null>(null)
  const [keywordDraft, setKeywordDraft] = useState<KeywordDraft>(emptyKeywordDraft)
  const [editingKeywordId, setEditingKeywordId] = useState<string | null>(null)
  const [faqDraft, setFAQDraft] = useState(emptyFAQDraft)
  const [editingFAQId, setEditingFAQId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const [response, profileResponse, insightsResponse] = await Promise.all([
        fetch('/api/admin/seo/strategy'),
        fetch('/api/admin/business-profile'),
        fetch('/api/admin/seo/insights'),
      ])
      const [result, profileResult, insightsResult] = await Promise.all([
        response.json() as Promise<{ success?: boolean; data?: SEOConfig; message?: string }>,
        profileResponse.json() as Promise<{ success?: boolean; data?: BusinessProfile; message?: string }>,
        insightsResponse.json() as Promise<{ success?: boolean; data?: SEOInsights; message?: string }>,
      ])
      if (!response.ok || !result.success || !result.data) throw new Error(result.message || 'Không thể tải chiến lược SEO')
      if (!profileResponse.ok || !profileResult.data) throw new Error(profileResult.message || 'Không thể tải business profile')
      setConfig(result.data)
      setProfile(profileResult.data)
      if (insightsResponse.ok && insightsResult.data) setInsights(insightsResult.data)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải chiến lược SEO')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function updateAI<K extends keyof SEOConfig['ai']>(field: K, value: SEOConfig['ai'][K]) {
    setConfig((current) => (current ? { ...current, ai: { ...current.ai, [field]: value } } : current))
  }

  function resetKeywordForm() {
    setKeywordDraft(emptyKeywordDraft)
    setEditingKeywordId(null)
  }

  function submitKeyword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!config || !keywordDraft.term.trim()) return
    const nextKeyword: SEOKeyword = {
      ...keywordDraft,
      id: editingKeywordId || `keyword-${Date.now()}`,
      term: keywordDraft.term.trim(),
      updatedAt: new Date().toISOString(),
    }
    setConfig({
      ...config,
      keywords: editingKeywordId
        ? config.keywords.map((keyword) => (keyword.id === editingKeywordId ? nextKeyword : keyword))
        : [nextKeyword, ...config.keywords],
    })
    resetKeywordForm()
  }

  function editKeyword(keyword: SEOKeyword) {
    setKeywordDraft({
      term: keyword.term,
      intent: keyword.intent,
      targetPage: keyword.targetPage,
      cluster: keyword.cluster,
      priority: keyword.priority,
      notes: keyword.notes,
      brief: keyword.brief || { audience: '', angle: '', questions: [], secondaryTerms: [], callToAction: '' },
      isActive: keyword.isActive,
    })
    setEditingKeywordId(keyword.id)
  }

  function removeKeyword(id: string) {
    setConfig((current) =>
      current ? { ...current, keywords: current.keywords.filter((keyword) => keyword.id !== id) } : current,
    )
    if (editingKeywordId === id) resetKeywordForm()
  }

  function resetFAQForm() {
    setFAQDraft(emptyFAQDraft)
    setEditingFAQId(null)
  }

  function submitFAQ(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!config || !faqDraft.question.trim() || !faqDraft.answer.trim()) return
    const nextFAQ: SEOFAQ = {
      ...faqDraft,
      id: editingFAQId || `faq-${Date.now()}`,
      question: faqDraft.question.trim(),
      answer: faqDraft.answer.trim(),
    }
    setConfig({
      ...config,
      ai: {
        ...config.ai,
        faqs: editingFAQId
          ? config.ai.faqs.map((faq) => (faq.id === editingFAQId ? nextFAQ : faq))
          : [...config.ai.faqs, nextFAQ],
      },
    })
    resetFAQForm()
  }

  function editFAQ(faq: SEOFAQ) {
    setFAQDraft({ question: faq.question, answer: faq.answer })
    setEditingFAQId(faq.id)
  }

  function removeFAQ(id: string) {
    setConfig((current) =>
      current ? { ...current, ai: { ...current.ai, faqs: current.ai.faqs.filter((faq) => faq.id !== id) } } : current,
    )
    if (editingFAQId === id) resetFAQForm()
  }

  async function save() {
    if (!config || saving) return
    setSaving(true)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/seo/strategy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      })
      const result = (await response.json()) as { success?: boolean; data?: SEOConfig; message?: string }
      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.message || 'Không thể lưu chiến lược SEO')
      }
      setConfig(result.data)
      toast.success('Đã lưu keyword map và cấu hình GEO/AIO.')
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu chiến lược SEO'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  async function createDraft(keywordId: string) {
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/posts/from-keyword', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywordId }),
      })
      const result = (await response.json()) as { data?: { id: string }; message?: string }
      if (!response.ok || !result.data) throw new Error(result.message || 'Không thể tạo draft')
      window.location.href = `/admin/posts/${result.data.id}`
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể tạo draft'
      setErrorMessage(msg)
      toast.error(msg)
    }
  }

  if (loading) {
    return (
      <div className="state-card">
        <p>Đang tải chiến lược SEO...</p>
      </div>
    )
  }

  if (!config) {
    return (
      <div className="state-card">
        <h3>Không thể tải chiến lược SEO</h3>
        <p>{errorMessage || 'Vui lòng thử lại.'}</p>
        <button type="button" onClick={() => void load()} className="btn btn-secondary">
          <RefreshCw size={15} aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    )
  }

  const activeKeywords = config.keywords.filter((keyword) => keyword.isActive).length

  return (
    <div className="min-w-0 pb-10">
      <header className="page-header">
        <div>
          <h1 className="page-title">Keyword &amp; GEO/AIO</h1>
          <p className="page-subtitle">
            Quản lý cụm từ khóa, intent, facts và nguồn dữ liệu có cấu trúc cho tìm kiếm và AI.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void load()} className="btn btn-secondary">
            <RefreshCw size={15} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} className="btn btn-primary">
            <Save size={15} aria-hidden="true" />
            <span>{saving ? 'Đang lưu...' : 'Lưu chiến lược'}</span>
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-card-top">
            <span className="stat-label">Keyword đang dùng</span>
            <Target size={16} aria-hidden="true" />
          </div>
          <p className="stat-value tabular-nums">{activeKeywords}</p>
        </div>
        <div className="stat-card">
          <div className="stat-card-top">
            <span className="stat-label">Khu vực phục vụ</span>
            <Globe2 size={16} aria-hidden="true" />
          </div>
          <p className="stat-value tabular-nums">{profile?.areaServed.length || 0}</p>
        </div>
        <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="stat-card">
          <div className="stat-card-top">
            <span className="stat-label">AI-readable endpoint</span>
            <Link2 size={16} aria-hidden="true" />
          </div>
          <p className="stat-value mono text-xl">/llms.txt</p>
          <span className="stat-subtext">Mở xem công khai</span>
        </a>
      </div>

      <section className="card">
        <div className="card-header">
          <div className="flex items-start gap-3">
            <Target size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
            <div>
              <h2 className="card-title">Keyword map theo intent</h2>
              <p className="page-subtitle">
                Mỗi keyword gắn với một mục đích và một trang đích rõ ràng.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={submitKeyword} className="grid gap-4">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Keyword / câu hỏi</span>
              <input
                required
                value={keywordDraft.term}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, term: event.target.value })}
                className="input"
                placeholder="Ví dụ: loa bookshelf quảng ngãi"
              />
            </label>
            <label className="field">
              <span className="field-label">Intent</span>
              <select
                value={keywordDraft.intent}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, intent: event.target.value as SEOKeywordIntent })}
                className="select"
              >
                <option value="transactional">Transactional</option>
                <option value="commercial">Commercial</option>
                <option value="informational">Informational</option>
                <option value="local">Local</option>
                <option value="navigational">Navigational</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Trang đích</span>
              <input
                value={keywordDraft.targetPage}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, targetPage: event.target.value })}
                className="input mono"
                placeholder="/trang-dich"
              />
            </label>
            <label className="field">
              <span className="field-label">Cluster</span>
              <input
                value={keywordDraft.cluster}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, cluster: event.target.value })}
                className="input"
                placeholder="Cluster"
              />
            </label>
            <label className="field">
              <span className="field-label">Ưu tiên</span>
              <select
                value={keywordDraft.priority}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, priority: event.target.value as SEOKeywordPriority })}
                className="select"
              >
                <option value="high">Ưu tiên cao</option>
                <option value="medium">Ưu tiên vừa</option>
                <option value="low">Ưu tiên thấp</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Ghi chú triển khai</span>
              <input
                value={keywordDraft.notes}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, notes: event.target.value })}
                className="input"
                placeholder="Nội dung cần nhấn mạnh"
              />
            </label>
          </div>

          <div className="form-inset-panel">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.04em] text-[var(--accent-text)]">
              Content brief
            </p>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Đối tượng đọc</span>
                <input
                  value={keywordDraft.brief?.audience || ''}
                  onChange={(event) =>
                    setKeywordDraft({
                      ...keywordDraft,
                      brief: { ...keywordDraft.brief!, audience: event.target.value },
                    })
                  }
                  className="input"
                />
              </label>
              <label className="field">
                <span className="field-label">Góc tiếp cận</span>
                <input
                  value={keywordDraft.brief?.angle || ''}
                  onChange={(event) =>
                    setKeywordDraft({
                      ...keywordDraft,
                      brief: { ...keywordDraft.brief!, angle: event.target.value },
                    })
                  }
                  className="input"
                />
              </label>
              <label className="field">
                <span className="field-label">Câu hỏi cần trả lời (mỗi dòng 1 câu)</span>
                <textarea
                  value={(keywordDraft.brief?.questions || []).join('\n')}
                  onChange={(event) =>
                    setKeywordDraft({
                      ...keywordDraft,
                      brief: { ...keywordDraft.brief!, questions: splitList(event.target.value) },
                    })
                  }
                  className="textarea"
                />
              </label>
              <label className="field">
                <span className="field-label">Secondary terms (mỗi dòng 1 cụm)</span>
                <textarea
                  value={(keywordDraft.brief?.secondaryTerms || []).join('\n')}
                  onChange={(event) =>
                    setKeywordDraft({
                      ...keywordDraft,
                      brief: { ...keywordDraft.brief!, secondaryTerms: splitList(event.target.value) },
                    })
                  }
                  className="textarea"
                />
              </label>
              <label className="field form-full">
                <span className="field-label">Call to action</span>
                <input
                  value={keywordDraft.brief?.callToAction || ''}
                  onChange={(event) =>
                    setKeywordDraft({
                      ...keywordDraft,
                      brief: { ...keywordDraft.brief!, callToAction: event.target.value },
                    })
                  }
                  className="input"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="checkbox-item">
              <input
                type="checkbox"
                checked={keywordDraft.isActive}
                onChange={(event) => setKeywordDraft({ ...keywordDraft, isActive: event.target.checked })}
              />
              <span>Dùng keyword này trong AI-readable output</span>
            </label>
            <div className="flex items-center gap-2">
              {editingKeywordId && (
                <button type="button" onClick={resetKeywordForm} className="btn btn-secondary btn-sm">
                  Hủy sửa
                </button>
              )}
              <button type="submit" className="btn btn-primary btn-sm">
                {editingKeywordId ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                <span>{editingKeywordId ? 'Cập nhật keyword' : 'Thêm keyword'}</span>
              </button>
            </div>
          </div>
        </form>

        <div className="table-wrap mt-6">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Keyword</th>
                <th>Intent</th>
                <th>Cluster / Trang đích</th>
                <th>Ưu tiên</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {config.keywords.map((keyword) => (
                <tr key={keyword.id}>
                  <td>
                    <p
                      className={`font-semibold ${
                        keyword.isActive ? 'text-[var(--text)]' : 'text-[var(--muted)] line-through'
                      }`}
                    >
                      {keyword.term}
                    </p>
                    {keyword.notes && <p className="mt-0.5 max-w-sm text-xs text-[var(--muted)]">{keyword.notes}</p>}
                  </td>
                  <td>
                    <span className="badge">{keyword.intent}</span>
                  </td>
                  <td>
                    <p className="text-xs font-medium text-[var(--text)]">{keyword.cluster}</p>
                    <p className="mono text-xs text-[var(--muted)]">{keyword.targetPage}</p>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        keyword.priority === 'high'
                          ? 'badge-danger'
                          : keyword.priority === 'medium'
                            ? 'badge-warning'
                            : ''
                      }`}
                    >
                      {keyword.priority}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="row-actions">
                      <button
                        type="button"
                        onClick={() => editKeyword(keyword)}
                        className="btn-icon"
                        aria-label={`Sửa keyword ${keyword.term}`}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeKeyword(keyword.id)}
                        className="btn-icon btn-icon-danger"
                        aria-label={`Xóa keyword ${keyword.term}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div className="flex items-start gap-3">
            <Link2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
            <div>
              <h2 className="card-title">Độ phủ nội dung &amp; liên kết nội bộ</h2>
              <p className="page-subtitle">Suy ra trực tiếp từ keyword map và bài viết thật.</p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="form-inset-panel">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.04em] text-[var(--accent-text)]">
              Keyword chưa phủ
            </p>
            <div className="grid gap-2.5">
              {insights?.uncoveredKeywords.length ? (
                insights.uncoveredKeywords.map(({ keyword }) => (
                  <div key={keyword.id} className="flex items-start justify-between gap-2 text-sm">
                    <span className="min-w-0 break-words text-[var(--text)]">{keyword.term}</span>
                    <button
                      type="button"
                      onClick={() => void createDraft(keyword.id)}
                      className="btn btn-secondary btn-sm shrink-0"
                    >
                      Tạo draft
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[var(--muted)]">Không có khoảng trống được phát hiện.</p>
              )}
            </div>
          </div>
          <div className="form-inset-panel">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.04em] text-[var(--accent-text)]">
              Cannibalization
            </p>
            <div className="grid gap-2.5">
              {insights?.cannibalizedKeywords.length ? (
                insights.cannibalizedKeywords.map(({ keyword, publishedPostIds }) => (
                  <p key={keyword.id} className="text-sm text-[var(--text)]">
                    {keyword.term}
                    <small className="block text-xs text-[var(--muted)]">
                      {publishedPostIds.length} bài published cùng keyword
                    </small>
                  </p>
                ))
              ) : (
                <p className="text-xs text-[var(--muted)]">Chưa phát hiện trùng lặp keyword.</p>
              )}
            </div>
          </div>
          <div className="form-inset-panel">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.04em] text-[var(--accent-text)]">
              Bài orphan
            </p>
            <div className="grid gap-2.5">
              {insights?.orphanPosts.length ? (
                insights.orphanPosts.map((post) => (
                  <Link
                    key={post.id}
                    href={`/admin/posts/${post.id}`}
                    className="text-sm font-medium text-[var(--accent-text)] hover:underline"
                  >
                    {post.title}
                  </Link>
                ))
              ) : (
                <p className="text-xs text-[var(--muted)]">Mọi bài published đều có liên kết nội bộ.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div className="flex items-start gap-3">
            <MapPin size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
            <div>
              <h2 className="card-title">Entity &amp; local signals</h2>
              <p className="page-subtitle">JSON-LD, footer, liên hệ và llms.txt đọc cùng một Business Profile.</p>
            </div>
          </div>
          <Link href="/admin/settings" className="btn btn-secondary btn-sm">
            <span>Sửa business profile</span>
          </Link>
        </div>
        {profile && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="form-inset-panel">
              <p className="detail-kv-label">Entity</p>
              <p className="detail-kv-value mt-1">{profile.name}</p>
            </div>
            <div className="form-inset-panel">
              <p className="detail-kv-label">NAP</p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {profile.phone}
                <br />
                {profile.address.formatted}
              </p>
            </div>
            <div className="form-inset-panel">
              <p className="detail-kv-label">Khu vực phục vụ</p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">{profile.areaServed.join(', ')}</p>
            </div>
          </div>
        )}
      </section>

      <section className="card mt-6">
        <div className="card-header">
          <div className="flex items-start gap-3">
            <Globe2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
            <div>
              <h2 className="card-title">GEO / AIO answer layer</h2>
              <p className="page-subtitle">Tạo knowsAbout, dịch vụ, facts, FAQ và /llms.txt.</p>
            </div>
          </div>
        </div>

        <label className="checkbox-item mb-5">
          <input
            type="checkbox"
            checked={config.ai.enabled}
            onChange={(event) => updateAI('enabled', event.target.checked)}
          />
          <span className="font-semibold">Bật AI discovery signals</span>
        </label>

        <div className="form-grid">
          <label className="field form-full">
            <span className="field-label">Định vị trả lời</span>
            <textarea
              value={config.ai.positioning}
              onChange={(event) => updateAI('positioning', event.target.value)}
              className="textarea"
            />
          </label>
          <label className="field">
            <span className="field-label">Entity facts (mỗi dòng 1 fact)</span>
            <textarea
              value={config.ai.entityFacts.join('\n')}
              onChange={(event) => updateAI('entityFacts', splitList(event.target.value))}
              className="textarea"
            />
          </label>
          <label className="field">
            <span className="field-label">Dịch vụ (mỗi dòng 1 dịch vụ)</span>
            <textarea
              value={config.ai.services.join('\n')}
              onChange={(event) => updateAI('services', splitList(event.target.value))}
              className="textarea"
            />
          </label>
          <label className="field form-full">
            <span className="field-label">Answer guidelines (mỗi dòng 1 nguyên tắc)</span>
            <textarea
              value={config.ai.answerGuidelines.join('\n')}
              onChange={(event) => updateAI('answerGuidelines', splitList(event.target.value))}
              className="textarea"
            />
          </label>
        </div>

        <div className="mt-6 border-t border-[var(--border)] pt-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">FAQ / câu hỏi tự nhiên</h3>
              <p className="text-xs text-[var(--muted)]">Dùng cho /llms.txt và đối chiếu FAQ schema công khai.</p>
            </div>
            {editingFAQId && (
              <button type="button" onClick={resetFAQForm} className="btn btn-secondary btn-sm">
                Hủy sửa FAQ
              </button>
            )}
          </div>
          <form onSubmit={submitFAQ} className="form-grid">
            <label className="field">
              <span className="field-label">Câu hỏi</span>
              <input
                required
                value={faqDraft.question}
                onChange={(event) => setFAQDraft({ ...faqDraft, question: event.target.value })}
                className="input"
                placeholder="Câu hỏi của khách hàng"
              />
            </label>
            <label className="field">
              <span className="field-label">Câu trả lời</span>
              <textarea
                required
                value={faqDraft.answer}
                onChange={(event) => setFAQDraft({ ...faqDraft, answer: event.target.value })}
                className="textarea"
                style={{ minHeight: '64px' }}
                placeholder="Câu trả lời có thể kiểm chứng"
              />
            </label>
            <div className="form-full flex justify-end">
              <button type="submit" className="btn btn-secondary btn-sm">
                {editingFAQId ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                <span>{editingFAQId ? 'Cập nhật FAQ' : 'Thêm FAQ'}</span>
              </button>
            </div>
          </form>

          <div className="mt-4 grid gap-3">
            {config.ai.faqs.map((faq) => (
              <div key={faq.id} className="form-inset-panel flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text)]">{faq.question}</p>
                  <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">{faq.answer}</p>
                </div>
                <div className="row-actions shrink-0">
                  <button
                    type="button"
                    onClick={() => editFAQ(faq)}
                    className="btn-icon"
                    aria-label={`Sửa FAQ ${faq.question}`}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFAQ(faq.id)}
                    className="btn-icon btn-icon-danger"
                    aria-label={`Xóa FAQ ${faq.question}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
