'use client'

import Link from 'next/link'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import { useState } from 'react'

export default function AdminLoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Đăng nhập thất bại')
      window.location.href = '/admin'
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Đăng nhập thất bại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-login-page">
      <main className="admin-login-card">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="brand-mark" aria-hidden="true">TD</span>
            <div>
              <p className="text-sm font-bold text-[var(--text)]">Tiến Đạt Audio</p>
              <p className="text-xs text-[var(--muted)]">Khu vực quản trị</p>
            </div>
          </div>
          <Link href="/" className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>
        </div>

        <div className="mt-7 border-t border-[var(--border)] pt-6">
          <h1 className="page-title">Đăng nhập quản trị</h1>
          <p className="page-subtitle">Quản lý sản phẩm, yêu cầu tư vấn, bài viết và SEO.</p>
        </div>

        <form onSubmit={submit} className="mt-6 grid gap-4">
          <div className="field">
            <label htmlFor="admin-username" className="field-label">Tên đăng nhập</label>
            <div className="relative">
              <UserRound
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                id="admin-username"
                required
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="input input-with-icon"
                placeholder="admin"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="admin-password" className="field-label">Mật khẩu</label>
            <div className="relative">
              <LockKeyhole
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                id="admin-password"
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="input input-with-icon input-with-trailing"
                placeholder="Nhập mật khẩu"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
              >
                {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="alert-banner alert-error" role="alert">
              {error}
            </div>
          )}

          <button disabled={loading} type="submit" className="btn btn-primary mt-1 w-full">
            {loading ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>
        </form>

        <p className="mt-6 border-t border-[var(--border)] pt-4 text-xs leading-5 text-[var(--muted)]">
          Tài khoản được xác thực qua biến môi trường <span className="mono font-semibold text-[var(--text)]">ADMIN_USERNAME</span> và <span className="mono font-semibold text-[var(--text)]">ADMIN_PASSWORD_HASH</span>.
        </p>
      </main>
    </div>
  )
}
