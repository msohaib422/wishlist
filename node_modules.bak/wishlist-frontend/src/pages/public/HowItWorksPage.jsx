import { useNavigate } from 'react-router-dom'
import { Search, UsersRound, Store, Gavel, CheckCircle2, ReceiptText, ShieldCheck, CircleDollarSign } from 'lucide-react'
import Button from '../../components/ui/Button'

const phases = [
  {
    label: 'Phase 1',
    title: 'Discover & shortlist',
    icon: Search,
    items: [
      'Browse the marketplace and compare specifications, prices and features.',
      'Save favourites to your personal wishlist so you can come back to them.',
      'Check live groups already forming near you for the exact model you want.',
    ],
  },
  {
    label: 'Phase 2',
    title: 'Form your group',
    icon: UsersRound,
    items: [
      'Create a group with a target size and a joining deadline, or join a compatible one.',
      'Groups are local — city and state compatibility keeps negotiations realistic.',
      'When the target is reached, the group locks and dealers are invited to quote.',
    ],
  },
  {
    label: 'Phase 3',
    title: 'Quotations & voting',
    icon: Gavel,
    items: [
      'Only identity-verified dealerships may submit quotations.',
      'Every revision is saved as a new immutable version — history is never overwritten.',
      'Each active member casts one vote per round. A strict majority selects the deal.',
    ],
  },
  {
    label: 'Phase 4',
    title: 'Purchase & verify',
    icon: CheckCircle2,
    items: [
      'Each buyer completes an individual purchase against the selected offer.',
      'Upload proof of sale; our admins verify it before the group can be completed.',
      'Dealers receive a success-fee invoice only for verified sales.',
    ],
  },
]

export default function HowItWorksPage() {
  const navigate = useNavigate()
  return (
    <div>
      <section className="bg-ink py-16 text-white md:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center md:px-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">The process</p>
          <h1 className="mt-3 text-3xl font-extrabold md:text-5xl">How group buying works</h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-white/60">We make collective car buying transparent, fair and secure. Here is exactly what happens from the moment you sign up to the moment you drive home.</p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 md:px-8">
        <div className="space-y-4">
          {phases.map(({ label, title, icon: Icon, items }, i) => (
            <div key={title} className="grid gap-5 rounded-2xl border border-line bg-surface p-6 md:grid-cols-[60px_1fr] md:p-8">
              <div className="flex items-start gap-3 md:block">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-accent/15 text-accent-dark"><Icon className="h-5 w-5" /></span>
                <span className="mt-2 block text-[10px] font-bold uppercase tracking-wider text-muted md:mt-3">{label}</span>
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-ink">{title}</h2>
                <ul className="mt-4 space-y-2.5">
                  {items.map((item) => <li key={item} className="flex gap-2.5 text-sm leading-relaxed text-muted"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />{item}</li>)}
                </ul>
              </div>
              <span className="sr-only">Step {i + 1}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-canvas py-14">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 md:grid-cols-3 md:px-8">
          {[
            { icon: ShieldCheck, title: 'For buyers', text: 'No platform participation fee. You pay only the price agreed with the dealer. Your vote and your purchase are yours alone.', cta: 'Browse cars', to: '/marketplace' },
            { icon: Store, title: 'For dealers', text: 'Get verified once, then receive qualified group requests. Respond with transparent, versioned quotations and win more business.', cta: 'Become a partner', to: '/register' },
            { icon: CircleDollarSign, title: 'Revenue model', text: 'We charge dealerships a configurable success fee only when a sale is verified. No sale, no fee.', cta: 'Learn more', to: '/how-it-works' },
          ].map(({ icon: Icon, title, text, cta, to }) => (
            <div key={title} className="rounded-2xl border border-line bg-surface p-6">
              <Icon className="h-6 w-6 text-accent-dark" />
              <h3 className="mt-4 text-sm font-bold text-ink">{title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">{text}</p>
              <button onClick={() => navigate(to)} className="mt-4 text-xs font-semibold text-accent-dark hover:underline">{cta} →</button>
            </div>
          ))}
        </div>
      </section>

      <section className="py-14 text-center">
        <h2 className="text-2xl font-extrabold text-ink">Ready to form your first group?</h2>
        <Button variant="accent" size="lg" className="mt-5" onClick={() => navigate('/register')}>Get started free</Button>
      </section>
    </div>
  )
}
