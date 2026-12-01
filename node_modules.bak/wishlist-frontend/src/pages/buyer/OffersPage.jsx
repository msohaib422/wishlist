import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { GitCompareArrows, Truck, ShieldCheck, Star, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Select } from '../../components/ui/Input'
import { StatusBadge } from '../../components/ui/Badge'
import { formatINR, cn } from '../../lib/utils'
import Button from '../../components/ui/Button'

export default function OffersPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState('')
  const { data: groups, isLoading, isError, refetch } = useQuery({
    queryKey: ['groups', 'with-offers'],
    queryFn: () => api.get('/groups?limit=50'),
  })
  const eligible = (groups?.data || []).filter((g) => (g.offerCount || 0) > 0)
  const groupId = selected || eligible[0]?._id || ''
  const { data: comparison, isLoading: cLoading } = useQuery({
    queryKey: ['offers', 'compare', groupId],
    queryFn: () => api.get(`/offers/compare/${groupId}`),
    enabled: Boolean(groupId),
  })
  const offers = comparison?.data?.offers || []
  const summary = comparison?.data?.summary || {}

  return (
    <div>
      <PageHeader eyebrow="Transparency" title="Offer comparison" description="Compare every verified dealer quotation side by side — prices, delivery and terms." />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : eligible.length ? (
        <>
          <div className="mb-5 max-w-xl">
            <Select label="Choose a group" value={groupId} onChange={(e) => setSelected(e.target.value)}>
              {eligible.map((g) => <option key={g._id} value={g._id}>{g.title} ({g.offerCount} offers)</option>)}
            </Select>
          </div>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Best price', value: summary.bestPrice ? formatINR(summary.bestPrice, true) : '—', icon: ShieldCheck, tone: 'text-success' },
              { label: 'Maximum saving', value: formatINR(summary.maxSavings || 0, true), icon: GitCompareArrows, tone: 'text-accent-dark' },
              { label: 'Fastest delivery', value: summary.fastestDelivery != null ? `${summary.fastestDelivery} days` : '—', icon: Truck, tone: 'text-info' },
            ].map(({ label, value, icon: Icon, tone }) => (
              <div key={label} className="rounded-2xl border border-line bg-surface p-4"><Icon className={cn('h-5 w-5', tone)} /><p className="mt-3 text-[11px] text-muted">{label}</p><p className="text-lg font-extrabold text-ink">{value}</p></div>
            ))}
          </div>
          {cLoading ? <LoadingState /> : offers.length ? (
            <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
              {offers.map((o) => (
                <div key={o._id} className={cn('flex flex-col rounded-2xl border bg-surface p-5', o.status === 'selected' ? 'border-success' : 'border-line')}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-ink">{o.dealerName}</p>
                      <p className="text-[11px] text-muted">{o.dealerLocation}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted"><Star className="h-3 w-3 fill-accent text-accent" /> {o.dealerRating || 'New'} ({o.dealerRatingCount || 0})</p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="mt-5 text-2xl font-extrabold text-ink">{formatINR(o.finalPrice, true)}</p>
                  <p className="text-[11px] text-muted">per unit · {o.status === 'selected' ? 'selected deal' : 'quotation'}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs">
                    <div><p className="text-[10px] text-muted">On-road</p><p className="font-semibold text-ink">{o.onRoadPrice ? formatINR(o.onRoadPrice, true) : '—'}</p></div>
                    <div><p className="text-[10px] text-muted">Delivery</p><p className="font-semibold text-ink">{o.deliveryDays} days</p></div>
                    <div><p className="text-[10px] text-muted">Discount</p><p className="font-semibold text-ink">{formatINR(o.discount || 0, true)}</p></div>
                    <div><p className="text-[10px] text-muted">Revision</p><p className="font-semibold text-ink">v{(o.revisionCount || 0) + 1}</p></div>
                  </div>
                  {o.extras?.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{o.extras.map((e) => <span key={e} className="rounded-md bg-canvas px-2 py-1 text-[10px] text-muted">{e}</span>)}</div>}
                  <Button variant="outline" size="sm" className="mt-5 w-full" onClick={() => navigate(`/groups/${groupId}/offers`)}>Open in group <ArrowRight className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
            </div>
          ) : <EmptyState title="No offers for this group" />}
        </>
      ) : <EmptyState icon={GitCompareArrows} title="No offers to compare yet" description="When dealers submit quotations for a locked group, they'll appear here." action={<Button onClick={() => navigate('/app/groups')}>Explore groups</Button>} />}
    </div>
  )
}
