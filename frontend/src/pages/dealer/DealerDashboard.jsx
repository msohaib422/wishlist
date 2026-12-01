import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { FileCheck2, ClipboardList, Handshake, ShoppingCart, BadgeCheck, ArrowRight, AlertCircle } from 'lucide-react'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, SectionTitle } from '../../components/ui/Misc'
import { StatCard, Card, CardHeader } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, LoadingState } from '../../components/ui/States'
import { formatINR, formatDate } from '../../lib/utils'
import Button from '../../components/ui/Button'

export default function DealerDashboard() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { data: analytics, isLoading } = useQuery({ queryKey: ['dealer', 'analytics'], queryFn: () => api.get('/dealers/analytics/me') })
  const { data: offers } = useQuery({ queryKey: ['offers', 'mine'], queryFn: () => api.get('/offers/mine?limit=5') })
  const { data: purchases } = useQuery({ queryKey: ['purchases', 'dealer'], queryFn: () => api.get('/purchases/dealer/list?limit=5') })
  const a = analytics?.data?.analytics
  const status = a?.verificationStatus || user?.dealer?.verificationStatus

  return (
    <div>
      <PageHeader eyebrow="Dealer portal" title={`Welcome, ${user?.dealer?.businessName || user?.name?.split(' ')[0]}`}
        description="Manage quotations, selected deals and verified sales."
        actions={<Button variant="accent" onClick={() => navigate('/dealer/groups')}><ClipboardList className="h-4 w-4" /> Find groups to quote</Button>} />

      {status !== 'verified' && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-5">
          <AlertCircle className="h-5 w-5 text-warning" />
          <div className="flex-1"><p className="text-sm font-bold text-ink">Your dealership is {status}</p><p className="text-xs text-muted">Only verified dealerships can submit quotations. Complete verification to start quoting.</p></div>
          <Button size="sm" onClick={() => navigate('/dealer/verification')}>Complete verification</Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active quotations" value={a?.offers?.active || 0} icon={ClipboardList} tone="info" sub={`${a?.offers?.selected || 0} selected`} />
        <StatCard label="Selected deals" value={a?.selectedDeals || 0} icon={Handshake} tone="accent" sub="Groups you won" />
        <StatCard label="Verified sales" value={a?.verifiedSales || 0} icon={ShoppingCart} tone="success" sub={`${a?.purchases?.evidence_submitted || 0} awaiting verification`} />
        <StatCard label="Success fees billed" value={formatINR(a?.billing?.totalBilled || 0, true)} icon={FileCheck2} tone="warning" sub={`${formatINR(a?.billing?.totalPaid || 0, true)} collected`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent quotations" action={<button onClick={() => navigate('/dealer/offers')} className="text-xs font-semibold text-accent-dark hover:underline">View all →</button>} />
          <div className="divide-y divide-line">
            {isLoading ? <LoadingState /> : (offers?.data?.items || []).map((o) => (
              <button key={o._id} onClick={() => navigate(`/groups/${o.group?._id}/offers`)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-canvas/60">
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{o.group?.title}</p><p className="text-[11px] text-muted">{o.group?.vehicle?.manufacturer?.name} {o.group?.vehicle?.model}</p></div>
                <span className="text-xs font-bold text-ink">{formatINR(o.finalPrice, true)}</span><StatusBadge status={o.status} />
              </button>
            ))}
            {!offers?.data?.items?.length && <div className="p-5"><EmptyState title="No quotations yet" description="Find eligible groups and submit your first offer." /></div>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Purchase progress" action={<button onClick={() => navigate('/dealer/purchases')} className="text-xs font-semibold text-accent-dark hover:underline">View all →</button>} />
          <div className="divide-y divide-line">
            {(purchases?.data?.items || []).map((p) => (
              <button key={p._id} onClick={() => navigate(`/purchases/${p._id}`)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-canvas/60">
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{p.group?.title}</p><p className="text-[11px] text-muted">{p.buyer?.name || 'Buyer'} · {formatDate(p.createdAt)}</p></div>
                <StatusBadge status={p.status} />
              </button>
            ))}
            {!purchases?.data?.items?.length && <div className="p-5"><EmptyState title="No purchases yet" description="Purchases against your selected offers will appear here." /></div>}
          </div>
        </Card>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-5">
        <BadgeCheck className="h-6 w-6 text-accent-dark" />
        <div className="flex-1"><p className="text-sm font-bold text-ink">Your rating: {a?.rating?.average || 'New'} / 5</p><p className="text-xs text-muted">Based on {a?.rating?.count || 0} approved buyer reviews.</p></div>
        <Button variant="outline" size="sm" onClick={() => navigate('/dealer/reviews')}>View reviews <ArrowRight className="h-4 w-4" /></Button>
      </div>
    </div>
  )
}
