import './admin.css'
import { AdminToastProvider } from '@/components/admin/AdminToastProvider'
import SonicAdminShell from '@/components/admin/SonicAdminShell'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-ui-scope">
      <AdminToastProvider>
        <SonicAdminShell>{children}</SonicAdminShell>
      </AdminToastProvider>
    </div>
  )
}
