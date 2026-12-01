import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, CarFront, Heart, UsersRound, GitCompareArrows, ShoppingCart, Star, Bell, UserRound,
  BadgeCheck, ClipboardList, Handshake, ReceiptText, ChartNoAxesCombined, ShieldCheck, Users,
  Building2, Factory, Flag, Menu, X, LogOut, ChevronDown,
} from 'lucide-react'
import Logo from '../Logo'
import NotificationBell from '../NotificationBell'
import { useAuthStore } from '../../store/authStore'
import { cn, initials } from '../../lib/utils'

const NAV = {
  buyer: [
    { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/marketplace', label: 'Marketplace', icon: CarFront },
    { to: '/app/wishlist', label: 'Wishlist', icon: Heart },
    { to: '/app/groups', label: 'My groups', icon: UsersRound },
    { to: '/app/offers', label: 'Offer comparison', icon: GitCompareArrows },
    { to: '/app/purchases', label: 'Purchases', icon: ShoppingCart },
    { to: '/app/reviews', label: 'Reviews', icon: Star },
    { to: '/notifications', label: 'Notifications', icon: Bell },
  ],
  dealer: [
    { to: '/dealer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dealer/verification', label: 'Verification', icon: BadgeCheck },
    { to: '/dealer/groups', label: 'Eligible groups', icon: ClipboardList },
    { to: '/dealer/offers', label: 'My quotations', icon: GitCompareArrows },
    { to: '/dealer/deals', label: 'Selected deals', icon: Handshake },
    { to: '/dealer/purchases', label: 'Purchases', icon: ShoppingCart },
    { to: '/dealer/billing', label: 'Billing', icon: ReceiptText },
    { to: '/dealer/analytics', label: 'Analytics', icon: ChartNoAxesCombined },
    { to: '/dealer/reviews', label: 'Reviews', icon: Star },
  ],
  admin: [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/dealers', label: 'Dealers', icon: Building2 },
    { to: '/admin/manufacturers', label: 'Manufacturers', icon: Factory },
    { to: '/admin/vehicles', label: 'Vehicles', icon: CarFront },
    { to: '/admin/groups', label: 'Groups', icon: UsersRound },
    { to: '/admin/offers', label: 'Quotations', icon: GitCompareArrows },
    { to: '/admin/purchases', label: 'Purchases', icon: ShoppingCart },
    { to: '/admin/reviews', label: 'Reviews', icon: Star },
    { to: '/admin/reports', label: 'Reports', icon: Flag },
    { to: '/admin/billing', label: 'Billing', icon: ReceiptText },
  ],
}

const ACCOUNT_PATH = {
  buyer: '/app/profile',
  dealer: '/dealer/verification',
  admin: '/admin/settings',
}

function SidebarContent({ role, onNavigate }) {
  const items = NAV[role] || NAV.buyer
  const accountPath = ACCOUNT_PATH[role] || ACCOUNT_PATH.buyer
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5"><Logo to={role === 'admin' ? '/admin' : role === 'dealer' ? '/dealer' : '/app'} /></div>
      <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-muted/70">Workspace</div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-6 scrollbar-thin">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition',
                isActive ? 'bg-ink text-white shadow-sm' : 'text-muted hover:bg-canvas hover:text-ink'
              )
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-line px-3 py-3">
        <NavLink
          to={accountPath}
          onClick={onNavigate}
          className={({ isActive }) => cn(
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition',
            isActive ? 'bg-ink text-white shadow-sm' : 'text-muted hover:bg-canvas hover:text-ink'
          )}
        >
          <UserRound className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate">Account &amp; settings</span>
        </NavLink>
      </div>
      <div className="border-t border-line p-4">
        <div className="rounded-xl bg-accent/10 p-3">
          <p className="text-[11px] font-bold text-ink">Buy together. Save more.</p>
          <p className="mt-1 text-[10px] leading-relaxed text-muted">Group buying unlocks prices no individual buyer can negotiate.</p>
        </div>
      </div>
    </div>
  )
}

export default function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const role = user?.role || 'buyer'

  const doLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">
        <SidebarContent role={role} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-surface shadow-2xl">
            <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-5 rounded-lg p-2 text-muted hover:bg-canvas"><X className="h-5 w-5" /></button>
            <SidebarContent role={role} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur md:px-7">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="grid h-10 w-10 place-items-center rounded-xl border border-line lg:hidden"><Menu className="h-5 w-5" /></button>
            <div>
              <p className="text-sm font-bold text-ink">{role === 'admin' ? 'Admin console' : role === 'dealer' ? 'Dealer portal' : 'Buyer portal'}</p>
              <p className="hidden text-[11px] text-muted sm:block">Welcome back, {user?.name?.split(' ')[0]}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <NotificationBell />
            <div className="relative">
              <button onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-canvas">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-xs font-bold text-white">{initials(user?.name)}</span>
                <ChevronDown className="hidden h-4 w-4 text-muted sm:block" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
                    <div className="border-b border-line px-4 py-3">
                      <p className="truncate text-xs font-bold text-ink">{user?.name}</p>
                      <p className="truncate text-[11px] text-muted">{user?.email}</p>
                    </div>
                    <button onClick={doLogout} className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-xs font-semibold text-danger hover:bg-danger/5">
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-7 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
