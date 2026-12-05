import { Navigate, Route, Routes } from 'react-router-dom'
import PublicLayout from './components/layout/PublicLayout'
import DashboardLayout from './components/layout/DashboardLayout'
import { useAuthStore } from './store/authStore'

import HomePage from './pages/public/HomePage'
import MarketplacePage from './pages/public/MarketplacePage'
import VehicleDetailPage from './pages/public/VehicleDetailPage'
import HowItWorksPage from './pages/public/HowItWorksPage'
import DealersPage from './pages/public/DealersPage'
import VerifyAgreementPage from './pages/public/VerifyAgreementPage'

import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'

import BuyerDashboard from './pages/buyer/BuyerDashboard'
import WishlistPage from './pages/buyer/WishlistPage'
import GroupsPage from './pages/buyer/GroupsPage'
import GroupDetailPage from './pages/group/GroupDetailPage'
import OffersPage from './pages/buyer/OffersPage'
import PurchasesPage from './pages/buyer/PurchasesPage'
import PurchaseDetailPage from './pages/buyer/PurchaseDetailPage'
import BuyerBillingPage from './pages/buyer/BuyerBillingPage'
import ReviewsPage from './pages/buyer/ReviewsPage'
import ProfilePage from './pages/buyer/ProfilePage'
import NotificationsPage from './pages/NotificationsPage'

import DealerDashboard from './pages/dealer/DealerDashboard'
import VerificationPage from './pages/dealer/VerificationPage'
import DealerProfilePage from './pages/dealer/DealerProfilePage'
import DealerSettingsPage from './pages/dealer/DealerSettingsPage'
import EligibleGroupsPage from './pages/dealer/EligibleGroupsPage'
import DealerOffersPage from './pages/dealer/DealerOffersPage'
import QuotationErrorBoundary from './pages/dealer/quotations/QuotationErrorBoundary'
import DealerDealsPage from './pages/dealer/DealerDealsPage'
import DealerPurchasesPage from './pages/dealer/DealerPurchasesPage'
import DealerBillingPage from './pages/dealer/DealerBillingPage'
import DealerAnalyticsPage from './pages/dealer/DealerAnalyticsPage'
import DealerReviewsPage from './pages/dealer/DealerReviewsPage'

import AdminDashboard from './pages/admin/AdminDashboard'
import AdminUsersPage from './pages/admin/AdminUsersPage'
import AdminDealersPage from './pages/admin/AdminDealersPage'
import AdminManufacturersPage from './pages/admin/AdminManufacturersPage'
import AdminVehiclesPage from './pages/admin/AdminVehiclesPage'
import AdminGroupsPage from './pages/admin/AdminGroupsPage'
import AdminOffersPage from './pages/admin/AdminOffersPage'
import AdminPurchasesPage from './pages/admin/AdminPurchasesPage'
import AdminReviewsPage from './pages/admin/AdminReviewsPage'
import AdminReportsPage from './pages/admin/AdminReportsPage'
import AdminBillingPage from './pages/admin/AdminBillingPage'
import AdminSettingsPage from './pages/admin/AdminSettingsPage'
import NotFoundPage from './pages/NotFoundPage'

function RequireAuth({ children, role }) {
  const { user, token } = useAuthStore()
  if (!user || !token) return <Navigate to="/login" replace />
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'dealer' ? '/dealer' : '/app'} replace />
  }
  return children
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="marketplace" element={<MarketplacePage />} />
        <Route path="vehicles/:id" element={<VehicleDetailPage />} />
        <Route path="how-it-works" element={<HowItWorksPage />} />
        <Route path="dealers" element={<DealersPage />} />
      </Route>

      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify/agreement/:token" element={<VerifyAgreementPage />} />

      <Route element={<RequireAuth><DashboardLayout /></RequireAuth>}>
        {/* Buyer */}
        <Route path="/app" element={<BuyerDashboard />} />
        <Route path="/app/marketplace" element={<MarketplacePage />} />
        <Route path="/app/wishlist" element={<WishlistPage />} />
        <Route path="/app/groups" element={<GroupsPage />} />
        <Route path="/app/offers" element={<OffersPage />} />
        <Route path="/app/purchases" element={<PurchasesPage />} />
        <Route path="/app/billing" element={<BuyerBillingPage />} />
        <Route path="/app/reviews" element={<ReviewsPage />} />
        <Route path="/app/profile" element={<ProfilePage />} />
        <Route path="/notifications" element={<NotificationsPage />} />

        {/* Shared authenticated detail pages */}
        <Route path="/groups/:id" element={<GroupDetailPage />} />
        <Route path="/groups/:id/vote" element={<GroupDetailPage initialTab="vote" />} />
        <Route path="/groups/:id/offers" element={<GroupDetailPage initialTab="offers" />} />
        <Route path="/groups/:id/purchase" element={<GroupDetailPage initialTab="purchase" />} />
        <Route path="/purchases/:id" element={<PurchaseDetailPage />} />

        {/* Dealer */}
        <Route path="/dealer" element={<RequireAuth role="dealer"><DealerDashboard /></RequireAuth>} />
        <Route path="/dealer/verification" element={<RequireAuth role="dealer"><VerificationPage /></RequireAuth>} />
        <Route path="/dealer/profile" element={<RequireAuth role="dealer"><DealerProfilePage /></RequireAuth>} />
        <Route path="/dealer/settings" element={<RequireAuth role="dealer"><DealerSettingsPage /></RequireAuth>} />
        <Route path="/dealer/groups" element={<RequireAuth role="dealer"><EligibleGroupsPage /></RequireAuth>} />
        <Route path="/dealer/offers" element={<RequireAuth role="dealer"><QuotationErrorBoundary><DealerOffersPage /></QuotationErrorBoundary></RequireAuth>} />
        <Route path="/dealer/deals" element={<RequireAuth role="dealer"><DealerDealsPage /></RequireAuth>} />
        <Route path="/dealer/purchases" element={<RequireAuth role="dealer"><DealerPurchasesPage /></RequireAuth>} />
        <Route path="/dealer/billing" element={<RequireAuth role="dealer"><DealerBillingPage /></RequireAuth>} />
        <Route path="/dealer/analytics" element={<RequireAuth role="dealer"><DealerAnalyticsPage /></RequireAuth>} />
        <Route path="/dealer/reviews" element={<RequireAuth role="dealer"><DealerReviewsPage /></RequireAuth>} />

        {/* Admin */}
        <Route path="/admin" element={<RequireAuth role="admin"><AdminDashboard /></RequireAuth>} />
        <Route path="/admin/users" element={<RequireAuth role="admin"><AdminUsersPage /></RequireAuth>} />
        <Route path="/admin/dealers" element={<RequireAuth role="admin"><AdminDealersPage /></RequireAuth>} />
        <Route path="/admin/manufacturers" element={<RequireAuth role="admin"><AdminManufacturersPage /></RequireAuth>} />
        <Route path="/admin/vehicles" element={<RequireAuth role="admin"><AdminVehiclesPage /></RequireAuth>} />
        <Route path="/admin/groups" element={<RequireAuth role="admin"><AdminGroupsPage /></RequireAuth>} />
        <Route path="/admin/offers" element={<RequireAuth role="admin"><AdminOffersPage /></RequireAuth>} />
        <Route path="/admin/purchases" element={<RequireAuth role="admin"><AdminPurchasesPage /></RequireAuth>} />
        <Route path="/admin/reviews" element={<RequireAuth role="admin"><AdminReviewsPage /></RequireAuth>} />
        <Route path="/admin/reports" element={<RequireAuth role="admin"><AdminReportsPage /></RequireAuth>} />
        <Route path="/admin/billing" element={<RequireAuth role="admin"><AdminBillingPage /></RequireAuth>} />
        <Route path="/admin/settings" element={<RequireAuth role="admin"><AdminSettingsPage /></RequireAuth>} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
