import { Link } from 'react-router-dom'
import { ShieldCheck, UsersRound, BadgePercent } from 'lucide-react'
import Logo from '../../components/Logo'

export default function AuthShell({ eyebrow, title, description, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-4 py-6 sm:px-10 lg:px-16">
        <Logo />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent-dark">{eyebrow}</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink md:text-3xl">{title}</h1>
          {description && <p className="mt-2 text-sm text-muted">{description}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-center text-xs text-muted">{footer}</div>}
        </div>
        <p className="text-center text-[11px] text-muted">© {new Date().getFullYear()} Wishlist · Group-buying automotive marketplace</p>
      </div>
      <div className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-50" style={{ backgroundImage: 'radial-gradient(circle at 70% 20%, #c8a24a33, transparent 50%)' }} />
        <img src="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1600&q=80" alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Buy together</p>
          <h2 className="mt-4 max-w-md text-4xl font-extrabold leading-tight">The smarter way to buy your next car.</h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/60">Pool demand with verified local buyers, compare dealer quotations side by side and decide together — with complete transparency.</p>
        </div>
        <div className="relative grid gap-3 sm:grid-cols-2">
          {[
            { icon: ShieldCheck, title: 'Verified dealerships', text: 'Documents checked before quoting.' },
            { icon: UsersRound, title: 'One member, one vote', text: 'Fair, transparent deal selection.' },
            { icon: BadgePercent, title: 'Zero buyer fees', text: 'You only pay the dealer price.' },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
              <Icon className="h-5 w-5 text-accent" /><p className="mt-3 text-xs font-bold">{title}</p><p className="mt-1 text-[11px] text-white/50">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
