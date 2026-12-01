import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { MapPin, Star, BadgeCheck, Building2, ArrowRight, X } from 'lucide-react'
import api from '../../lib/api'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { PageHeader } from '../../components/ui/Misc'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'

export default function DealersPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState(null)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dealers', 'public'],
    queryFn: () => api.get('/dealers'),
  })
  const dealers = data?.data?.items || []

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-12">
      <PageHeader eyebrow="Our partners" title="Verified dealerships" description="Every dealership on Wishlist is identity and document verified before they can submit a quotation." />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : dealers.length ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {dealers.map((d) => (
            <button key={d._id} onClick={() => setSelected(d)} className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:-translate-y-1 hover:shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-white"><Building2 className="h-5 w-5" /></span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700"><BadgeCheck className="h-3 w-3" /> Verified</span>
              </div>
              <h3 className="mt-4 text-sm font-bold text-ink">{d.businessName}</h3>
              <p className="mt-0.5 text-xs text-muted">{d.businessType}</p>
              <div className="mt-3 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />{d.address?.city}, {d.address?.state}</div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink"><Star className="h-3.5 w-3.5 fill-accent text-accent" /> {d.rating?.average || 'New'} <span className="font-normal text-muted">({d.rating?.count || 0})</span></span>
                <span className="text-xs font-semibold text-accent-dark">View profile →</span>
              </div>
            </button>
          ))}
        </div>
      ) : <EmptyState title="No dealerships yet" description="Partner dealerships will appear here once verified." />}

      <div className="mt-12 rounded-3xl bg-ink p-8 text-center text-white md:p-12">
        <h2 className="text-2xl font-extrabold">Own a dealership?</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-white/60">Join Wishlist as a verified partner and receive qualified group-buy requests from serious buyers in your area.</p>
        <Button variant="accent" className="mt-6" onClick={() => navigate('/register')}>Register your dealership <ArrowRight className="h-4 w-4" /></Button>
      </div>

      <Modal open={Boolean(selected)} onOpenChange={(v) => !v && setSelected(null)} title={selected?.businessName} description={selected?.businessType}>
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 rounded-xl bg-canvas p-4">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-ink text-white"><Building2 className="h-6 w-6" /></span>
              <div><p className="text-sm font-bold text-ink">{selected.businessName}</p><p className="text-xs text-muted">{selected.totalVerifiedSales || 0} verified sales</p></div>
            </div>
            <p className="text-sm leading-relaxed text-muted">{selected.description || 'This dealership serves buyers across its service areas with transparent group pricing.'}</p>
            <div><p className="text-xs font-bold text-ink">Service areas</p><div className="mt-2 flex flex-wrap gap-2">{(selected.serviceAreas || []).map((a) => <span key={a} className="rounded-lg bg-canvas px-2.5 py-1 text-xs text-ink-soft">{a}</span>)}</div></div>
            <div className="flex items-center gap-1 text-xs text-muted"><MapPin className="h-4 w-4" />{selected.address?.line1}, {selected.address?.city} {selected.address?.pincode}</div>
            <Button className="w-full" onClick={() => { setSelected(null); navigate('/register') }}>Register to request quotations</Button>
          </div>
        )}
      </Modal>
    </div>
  )
}
