import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Handshake, ArrowRight, CircleDollarSign } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { formatINR, formatDate } from '../../lib/utils'

export default function DealerDealsPage() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['offers', 'deals'], queryFn: () => api.get('/offers/deals'), staleTime: 0, refetchOnMount: 'always' })
  const items = data?.data?.items || []
  return (
    <div>
      <PageHeader eyebrow="Won business" title="Selected deals" description="Groups that selected your quotation. Purchases are completed individually by each buyer." />
      <VerificationRequiredNotice />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : items.length ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {items.map((g) => (
            <div key={g._id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-success/10 text-success"><Handshake className="h-5 w-5" /></span>
                <StatusBadge status={g.status} />
              </div>
              <h3 className="mt-4 text-sm font-bold text-ink">{g.title}</h3>
              <p className="mt-1 text-xs text-muted">{g.vehicle?.manufacturer?.name} {g.vehicle?.model} · {g.memberCount} buyers</p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
                <div><p className="text-[10px] uppercase tracking-wide text-muted">Selected on</p><p className="text-xs font-bold text-ink">{formatDate(g.selectedAt)}</p></div>
                <div><p className="text-[10px] uppercase tracking-wide text-muted">Purchase window</p><p className="text-xs font-bold text-ink">{formatDate(g.purchaseDeadline)}</p></div>
              </div>
              {g.selectedOffer && <p className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent-dark"><CircleDollarSign className="h-4 w-4" /> Winning offer</p>}
              <button onClick={() => navigate(`/groups/${g._id}/purchase`)} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-accent-dark hover:underline">Open group <ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      ) : <EmptyState icon={Handshake} title="No selected deals yet" description="When a group votes for your quotation, it will appear here." />}
    </div>
  )
}
