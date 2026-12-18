import { lazy, Suspense, type ReactNode } from 'react'
import { Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Navbar } from '@/components/layout/Navbar'
import { Footer } from '@/components/layout/Footer'
import { RequireAdmin, RequireAuth } from '@/components/layout/RouteGuards'
import { SetupNotice } from '@/components/layout/SetupNotice'
import { Assistant } from '@/components/Assistant'
import { PageLoader } from '@/components/ui'
import { isSupabaseConfigured } from '@/lib/config'
import { AuthProvider } from '@/contexts/AuthContext'
import { CatalogProvider } from '@/contexts/CatalogContext'
import { I18nProvider } from '@/contexts/I18nContext'
import { LocationProvider } from '@/contexts/LocationContext'
import { ToastProvider } from '@/contexts/ToastContext'

const Landing = lazy(() => import('@/pages/Landing'))
const Explore = lazy(() => import('@/pages/Explore'))
const MapPage = lazy(() => import('@/pages/MapPage'))
const ItemDetail = lazy(() => import('@/pages/ItemDetail'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Matches = lazy(() => import('@/pages/Matches'))
const Claims = lazy(() => import('@/pages/Claims'))
const Notifications = lazy(() => import('@/pages/Notifications'))
const Profile = lazy(() => import('@/pages/Profile'))
const Admin = lazy(() => import('@/pages/Admin'))
const NotFound = lazy(() => import('@/pages/NotFound'))
const Login = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.Login })))
const Signup = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.Signup })))
const ForgotPassword = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.ForgotPassword })))
const ResetPassword = lazy(() => import('@/pages/Auth').then((m) => ({ default: m.ResetPassword })))
const ReportLost = lazy(() => import('@/pages/ReportPages').then((m) => ({ default: m.ReportLost })))
const ReportFound = lazy(() => import('@/pages/ReportPages').then((m) => ({ default: m.ReportFound })))

/** Standard page chrome: sticky navbar + footer. */
function Layout() {
  return (<><Navbar /><div className="min-h-[calc(100dvh-5rem)]"><Suspense fallback={<PageLoader />}><Outlet /></Suspense></div><Footer /></>)
}
/** Full-bleed map: navbar floats over the map, no footer. */
function MapLayout() {
  return (<div className="relative h-dvh w-full overflow-hidden"><Navbar overlay /><Suspense fallback={<PageLoader />}><Outlet /></Suspense></div>)
}

function Backdrop() { return <div className="app-bg" aria-hidden><div className="app-grid" /></div> }

function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (<><Backdrop />{children}{pathname !== '/map' && <Assistant />}</>)
}

export default function App() {
  if (!isSupabaseConfigured) return (<><Backdrop /><SetupNotice /></>)
  return (
    <I18nProvider><ToastProvider><AuthProvider><CatalogProvider><LocationProvider>
      <Shell>
        <Routes>
          <Route element={<MapLayout />}><Route path="/map" element={<MapPage />} /></Route>
          <Route element={<Layout />}>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} /><Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/explore" element={<Explore />} /><Route path="/item/:id" element={<ItemDetail />} />
            <Route element={<RequireAuth />}>
              <Route path="/report-lost" element={<ReportLost />} /><Route path="/report-found" element={<ReportFound />} />
              <Route path="/dashboard" element={<Dashboard />} /><Route path="/matches" element={<Matches />} /><Route path="/claims" element={<Claims />} />
              <Route path="/notifications" element={<Notifications />} /><Route path="/profile" element={<Profile />} />
              <Route element={<RequireAdmin />}><Route path="/admin" element={<Admin />} /></Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Shell>
    </LocationProvider></CatalogProvider></AuthProvider></ToastProvider></I18nProvider>
  )
}
