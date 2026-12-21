'use client'

import { useCallback, useEffect, useState } from 'react'
import { MapPin, RefreshCw, Save } from 'lucide-react'
import { useAdminToast } from '@/components/admin/AdminToastProvider'
import type { BusinessProfile } from '@/lib/business-profile'

function lines(value: string[]) {
  return value.join('\n')
}

function splitLines(value: string) {
  return value.split('\n').map((item) => item.trim()).filter(Boolean)
}

export default function AdminBusinessProfileManager() {
  const toast = useAdminToast()
  const [profile, setProfile] = useState<BusinessProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/business-profile')
      const result = (await response.json()) as { success?: boolean; data?: BusinessProfile; message?: string }
      if (!response.ok || !result.data) throw new Error(result.message || 'Không thể tải thông tin doanh nghiệp')
      setProfile(result.data)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải thông tin doanh nghiệp')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function update<K extends keyof BusinessProfile>(field: K, value: BusinessProfile[K]) {
    setProfile((current) => (current ? { ...current, [field]: value } : current))
  }

  function updateAddress<K extends keyof BusinessProfile['address']>(field: K, value: string) {
    setProfile((current) => (current ? { ...current, address: { ...current.address, [field]: value } } : current))
  }

  async function save() {
    if (!profile || saving) return
    setSaving(true)
    setErrorMessage('')
    try {
      const response = await fetch('/api/admin/business-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile }),
      })
      const result = (await response.json()) as { success?: boolean; data?: BusinessProfile; message?: string }
      if (!response.ok || !result.data) throw new Error(result.message || 'Không thể lưu thông tin doanh nghiệp')
      setProfile(result.data)
      toast.success('Đã đồng bộ NAP cho footer, trang liên hệ, schema và llms.txt')
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Không thể lưu thông tin doanh nghiệp'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="state-card">
        <p>Đang tải thông tin doanh nghiệp...</p>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="state-card">
        <h3>Không thể tải Business Profile</h3>
        <p>{errorMessage || 'Vui lòng thử lại sau.'}</p>
        <button type="button" onClick={() => void load()} className="btn btn-secondary">
          <RefreshCw size={15} aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    )
  }

  return (
    <section className="form-card">
      <div className="card-header">
        <div className="flex items-start gap-3">
          <MapPin size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
          <div>
            <h2 className="card-title">Hồ sơ doanh nghiệp (NAP)</h2>
            <p className="page-subtitle">
              Nguồn dữ liệu duy nhất cho footer, trang liên hệ, LocalBusiness schema và llms.txt.
            </p>
          </div>
        </div>
        <button type="button" onClick={() => void save()} disabled={saving} className="btn btn-primary">
          <Save size={15} aria-hidden="true" />
          <span>{saving ? 'Đang lưu...' : 'Lưu hồ sơ'}</span>
        </button>
      </div>

      {errorMessage && (
        <div className="alert-banner alert-error mb-4" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="form-grid">
        <label className="field">
          <span className="field-label">Tên doanh nghiệp</span>
          <input value={profile.name} onChange={(event) => update('name', event.target.value)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">Tên thay thế</span>
          <input value={profile.alternateName} onChange={(event) => update('alternateName', event.target.value)} className="input" />
        </label>
        <label className="field form-full">
          <span className="field-label">Mô tả thực thể</span>
          <textarea value={profile.description} onChange={(event) => update('description', event.target.value)} className="textarea" />
        </label>
        <label className="field">
          <span className="field-label">Website canonical</span>
          <input value={profile.siteUrl} onChange={(event) => update('siteUrl', event.target.value)} className="input mono" />
        </label>
        <label className="field">
          <span className="field-label">Logo URL</span>
          <input value={profile.logo} onChange={(event) => update('logo', event.target.value)} className="input mono" />
        </label>
        <label className="field">
          <span className="field-label">Điện thoại</span>
          <input value={profile.phone} onChange={(event) => update('phone', event.target.value)} className="input tabular-nums" />
        </label>
        <label className="field">
          <span className="field-label">Email</span>
          <input type="email" value={profile.email} onChange={(event) => update('email', event.target.value)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">Năm bắt đầu hoạt động</span>
          <input
            value={profile.foundingDate ?? ''}
            placeholder="2005"
            maxLength={10}
            onChange={(event) => update('foundingDate', event.target.value || undefined)}
            className="input tabular-nums"
          />
        </label>
        <label className="field form-full">
          <span className="field-label">Địa chỉ hiển thị</span>
          <textarea value={profile.address.formatted} onChange={(event) => updateAddress('formatted', event.target.value)} className="textarea" />
        </label>
        <label className="field">
          <span className="field-label">Số nhà / đường</span>
          <input value={profile.address.streetAddress} onChange={(event) => updateAddress('streetAddress', event.target.value)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">Thành phố / địa phương</span>
          <input value={profile.address.addressLocality} onChange={(event) => updateAddress('addressLocality', event.target.value)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">Tỉnh / vùng</span>
          <input value={profile.address.addressRegion} onChange={(event) => updateAddress('addressRegion', event.target.value)} className="input" />
        </label>
        <label className="field">
          <span className="field-label">Mã quốc gia</span>
          <input value={profile.address.addressCountry} maxLength={2} onChange={(event) => updateAddress('addressCountry', event.target.value)} className="input mono" />
        </label>
        <label className="field">
          <span className="field-label">Vĩ độ</span>
          <input
            type="number"
            step="any"
            value={profile.latitude ?? ''}
            onChange={(event) => update('latitude', event.target.value ? Number(event.target.value) : undefined)}
            className="input tabular-nums"
          />
        </label>
        <label className="field">
          <span className="field-label">Kinh độ</span>
          <input
            type="number"
            step="any"
            value={profile.longitude ?? ''}
            onChange={(event) => update('longitude', event.target.value ? Number(event.target.value) : undefined)}
            className="input tabular-nums"
          />
        </label>
        <label className="field">
          <span className="field-label">Giờ mở cửa (mỗi dòng 1 khung)</span>
          <textarea value={lines(profile.businessHours)} onChange={(event) => update('businessHours', splitLines(event.target.value))} className="textarea" />
        </label>
        <label className="field">
          <span className="field-label">Khu vực phục vụ (mỗi dòng 1 nơi)</span>
          <textarea value={lines(profile.areaServed)} onChange={(event) => update('areaServed', splitLines(event.target.value))} className="textarea" />
        </label>
        <label className="field">
          <span className="field-label">Dịch vụ (mỗi dòng 1 dịch vụ)</span>
          <textarea value={lines(profile.services)} onChange={(event) => update('services', splitLines(event.target.value))} className="textarea" />
        </label>
        <label className="field">
          <span className="field-label">Social URLs (mỗi dòng 1 URL)</span>
          <textarea value={lines(profile.socialLinks)} onChange={(event) => update('socialLinks', splitLines(event.target.value))} className="textarea mono" />
        </label>
        <label className="field form-full">
          <span className="field-label">Google Maps embed URL</span>
          <textarea value={profile.mapEmbedUrl} onChange={(event) => update('mapEmbedUrl', event.target.value)} className="textarea mono" />
        </label>
        <label className="field form-full">
          <span className="field-label">Google Maps public URL</span>
          <input value={profile.mapUrl} onChange={(event) => update('mapUrl', event.target.value)} className="input mono" />
        </label>
      </div>
    </section>
  )
}
