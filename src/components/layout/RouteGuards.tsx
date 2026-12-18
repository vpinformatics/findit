import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { PageLoader, EmptyState } from '@/components/ui'
import { ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonClass } from '@/components/ui'

export function RequireAuth() {
  const { session, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <PageLoader label="Checking your session…" />
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Outlet />
}

export function RequireAdmin() {
  const { isAdmin, profile, loading } = useAuth()
  if (loading || !profile) return <PageLoader label="Checking permissions…" />
  if (!isAdmin) {
    return (
      <div className="container-page py-16"><EmptyState icon={<ShieldAlert className="h-7 w-7" />} title="Administrators only"
        action={<Link to="/dashboard" className={buttonClass('glass')}>Back to dashboard</Link>}>
        You don’t have permission to open this page. Admin access is granted in the database and cannot be requested from the app.</EmptyState></div>
    )
  }
  return <Outlet />
}
