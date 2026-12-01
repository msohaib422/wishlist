import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Menu, X, ArrowRight } from 'lucide-react'
import Logo from '../Logo'
import { useAuthStore } from '../../store/authStore'
import { cn } from '../../lib/utils'
import Button from '../ui/Button'

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/marketplace', label: 'Marketplace' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/dealers', label: 'For dealers' },
]

export default function PublicLayout() {
  const [open, setOpen] = useState(false)
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const dashboard = user?.role === 'admin' ? '/admin' : user?.role === 'dealer' ? '/dealer' : '/app'

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-17 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {links.map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('rounded-lg px-3.5 py-2 text-[13px] font-medium transition', isActive ? 'bg-canvas text-ink' : 'text-muted hover:text-ink')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate(dashboard)}>Dashboard</Button>
                <Button size="sm" onClick={() => navigate(dashboard)}>Open portal <ArrowRight className="h-4 w-4" /></Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>Sign in</Button>
                <Button variant="accent" size="sm" onClick={() => navigate('/register')}>Get started</Button>
              </>
            )}
          </div>
          <button onClick={() => setOpen((v) => !v)} className="grid h-10 w-10 place-items-center rounded-xl border border-line md:hidden" aria-label="Menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-line bg-surface px-4 py-3 md:hidden">
            {links.map(({ to, label }) => (
              <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink hover:bg-canvas">{label}</Link>
            ))}
            <div className="mt-3 flex gap-2 border-t border-line pt-3">
              {user ? (
                <Button className="flex-1" size="sm" onClick={() => navigate(dashboard)}>Open portal</Button>
              ) : (
                <>
                  <Button variant="outline" className="flex-1" size="sm" onClick={() => navigate('/login')}>Sign in</Button>
                  <Button variant="accent" className="flex-1" size="sm" onClick={() => navigate('/register')}>Get started</Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-line bg-ink text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-4 md:px-8">
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-xs leading-relaxed text-white/55">The group-buying marketplace for cars. Pool demand, compare verified dealer quotations and unlock a better price together.</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">Explore</p>
            <div className="mt-4 space-y-2.5 text-xs text-white/55">
              <Link to="/marketplace" className="block hover:text-accent">Marketplace</Link>
              <Link to="/how-it-works" className="block hover:text-accent">How group buying works</Link>
              <Link to="/dealers" className="block hover:text-accent">Partner with us</Link>
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">Trust</p>
            <div className="mt-4 space-y-2.5 text-xs text-white/55">
              <p>Verified dealerships only</p>
              <p>Transparent offer comparison</p>
              <p>One-vote-per-member governance</p>
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">Get started</p>
            <p className="mt-4 text-xs leading-relaxed text-white/55">Create an account in under a minute. Buyers never pay a platform fee.</p>
            <Button variant="accent" size="sm" className="mt-4" onClick={() => navigate('/register')}>Create free account</Button>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-5 text-center text-[11px] text-white/40">
          © {new Date().getFullYear()} Wishlist. A group-buying automotive marketplace.
        </div>
      </footer>
    </div>
  )
}
