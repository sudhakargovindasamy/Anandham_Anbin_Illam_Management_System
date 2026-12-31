import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppIntroSplash } from './components/AppIntroSplash'
import { InstallAppBanner } from './components/InstallAppBanner'
import { LoadingSpinner } from './components/LoadingSpinner'
import { MandatoryUpdateModal } from './components/MandatoryUpdateModal'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AppLayout } from './layouts/AppLayout'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
const CookingPage = lazy(() => import('./pages/CookingPage').then((m) => ({ default: m.CookingPage })))
const CleaningPage = lazy(() => import('./pages/CleaningPage').then((m) => ({ default: m.CleaningPage })))
const FoodPage = lazy(() => import('./pages/FoodPage').then((m) => ({ default: m.FoodPage })))
const BillingPage = lazy(() => import('./pages/BillingPage').then((m) => ({ default: m.BillingPage })))
const ExpensePage = lazy(() => import('./pages/ExpensePage').then((m) => ({ default: m.ExpensePage })))
const MembersPage = lazy(() => import('./pages/MembersPage').then((m) => ({ default: m.MembersPage })))
const DatabasePage = lazy(() => import('./pages/DatabasePage').then((m) => ({ default: m.DatabasePage })))
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
)
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ChangePasswordPage = lazy(() =>
  import('./pages/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage }))
)
const ComplaintsPage = lazy(() =>
  import('./pages/ComplaintsPage').then((m) => ({ default: m.ComplaintsPage }))
)

export function App() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading page..." />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/cooking" element={<CookingPage />} />
          <Route path="/cleaning" element={<CleaningPage />} />
          <Route path="/food" element={<FoodPage />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/expense" element={<ExpensePage />} />
          <Route
            path="/members"
            element={
              <ProtectedRoute requiredRole="ADMIN">
                <MembersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/database"
            element={
              <ProtectedRoute requiredRole="ADMIN">
                <DatabasePage />
              </ProtectedRoute>
            }
          />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/complaints" element={<ComplaintsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/account/password" element={<ChangePasswordPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AppIntroSplash />
      <InstallAppBanner />
      <MandatoryUpdateModal />
    </Suspense>
  )
}

export default App
