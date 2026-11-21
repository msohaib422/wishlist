import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, UsersRound, ShieldCheck, BadgePercent, Gavel, Search, Sparkles } from 'lucide-react'
import api from '../../lib/api'
import VehicleCard from '../../components/VehicleCard'
import { SkeletonCard } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { useAuthStore } from '../../store/authStore'

const steps = [
  { icon: Search, title: 'Find your car', text: 'Explore verified models, compare specs and shortlist your favourites.' },
  { icon: UsersRound, title: 'Join a group', text: 'Match with buyers who want the same car in your city.' },
  { icon: Gavel, title: 'Compare & vote', text: 'Verified dealers submit quotations. Every member gets one vote.' },
  { icon: BadgePercent, title: 'Buy for less', text: 'Complete your individual purchase and unlock the group price.' },
]

export default function HomePage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', 'featured'],
    queryFn: () => api.get('/catalog/vehicles?featured=true&limit=4&sort=popular'),
  })
  const vehicles = data?.data || []
  const start = () => navigate(user ? '/app/groups' : '/register')

  return (
    <div>
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 80% 10%, #c8a24a33, transparent 45%), radial-gradient(circle at 10% 90%, #2563eb22, transparent 45%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-2 md:items-center md:px-8 md:py-24">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent">
              <Sparkles className="h-3.5 w-3.5" /> Group buying, reimagined
            </span>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight md:text-6xl">
              Your next car,<br /><span className="text-accent">better together.</span>
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/60 md:text-base">
              Pool your buying power with other buyers, compare transparent quotations from verified dealerships and unlock a price no individual negotiation can match.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button variant="accent" size="lg" onClick={start}>Start buying together <ArrowRight className="h-4 w-4" /></Button>
              <Button variant="outline" size="lg" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => navigate('/marketplace')}>Explore cars</Button>
            </div>
            <div className="mt-10 flex flex-wrap gap-8">
              {[['5,000+', 'Buyers'], ['180+', 'Verified dealers'], ['Rs. 14 Cr+', 'Group savings']].map(([n, l]) => (
                <div key={l}><p className="text-xl font-extrabold text-white">{n}</p><p className="text-[11px] text-white/50">{l}</p></div>
              ))}
            </div>
          </div>
          <div className="relative animate-fade-up">
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/10 to-transparent p-3 shadow-2xl">
              <img src="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80" alt="Premium car" className="h-72 w-full rounded-2xl object-cover md:h-96" />
              <div className="absolute bottom-8 left-8 right-8 rounded-2xl border border-white/15 bg-ink/80 p-4 backdrop-blur">
                <div className="flex items-center justify-between">
                  <div><p className="text-[10px] uppercase tracking-wider text-white/50">Group deal</p><p className="text-lg font-extrabold text-white">Hyundai Creta SX(O)</p></div>
                  <div className="text-right"><p className="text-[10px] uppercase tracking-wider text-white/50">Group price</p><p className="text-lg font-extrabold text-accent">Rs. 15.9 Lac</p></div>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-4/5 rounded-full bg-accent" /></div>
                <p className="mt-2 text-[11px] text-white/50">8 of 10 members joined · 3 dealer offers received</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent-dark">Trending now</p><h2 className="mt-2 text-2xl font-extrabold text-ink md:text-3xl">Cars buyers are grouping around</h2></div>
          <Button variant="outline" onClick={() => navigate('/marketplace')}>View all cars <ArrowRight className="h-4 w-4" /></Button>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {isLoading ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />) : vehicles.map((v) => <VehicleCard key={v._id} vehicle={v} />)}
        </div>
      </section>

      <section className="border-y border-line bg-canvas py-16">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <div className="text-center"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent-dark">How it works</p><h2 className="mt-2 text-2xl font-extrabold text-ink md:text-3xl">Four steps to a better price</h2></div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className="relative rounded-2xl border border-line bg-surface p-6">
                <span className="absolute right-5 top-4 text-4xl font-black text-canvas">0{i + 1}</span>
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/15 text-accent-dark"><Icon className="h-5 w-5" /></span>
                <h3 className="mt-5 text-sm font-bold text-ink">{title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-8">
        <div className="grid items-center gap-10 rounded-3xl bg-ink p-8 text-white md:grid-cols-2 md:p-12">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Why Wishlist</p>
            <h2 className="mt-3 text-2xl font-extrabold md:text-3xl">Built on trust, not promises.</h2>
            <p className="mt-4 text-sm leading-relaxed text-white/60">Every dealer is verified by our team. Every offer is versioned and visible. Every member gets one vote. No hidden fees for buyers — ever.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: ShieldCheck, title: 'Verified dealers', text: 'Documents checked before quoting.' },
              { icon: Gavel, title: 'Fair voting', text: 'One member, one vote, every round.' },
              { icon: BadgePercent, title: 'Zero buyer fees', text: 'Buyers pay only the dealer price.' },
              { icon: UsersRound, title: 'Real groups', text: 'Local buyers with real intent.' },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <Icon className="h-5 w-5 text-accent" /><p className="mt-3 text-xs font-bold">{title}</p><p className="mt-1 text-[11px] text-white/50">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-accent py-14 text-center">
        <h2 className="text-2xl font-extrabold text-ink md:text-3xl">Ready to pay less for your next car?</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-ink/70">Join thousands of buyers who bought together and saved more.</p>
        <Button size="lg" className="mt-6" onClick={start}>Create your free account <ArrowRight className="h-4 w-4" /></Button>
      </section>
    </div>
  )
}
