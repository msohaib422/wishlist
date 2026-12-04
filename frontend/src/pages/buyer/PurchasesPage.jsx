import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ShoppingCart, ArrowRight } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { formatINR, formatDate } from '../../lib/utils'
import Button from '../../components/ui/Button'
import { AdvancePaymentStatus } from '../../components/finance/AdvanceInvoiceDocument'

export default function PurchasesPage() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['purchases', 'mine'], queryFn: () => api.get('/purchases/mine') })
  const items = data?.data?.items || []

  return (
    <div>
      <PageHeader eyebrow="Orders" title="My purchases" description="Track each individual purchase from initiation through verification." />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : items.length ? (
        <div className="space-y-4">
          {items.map((p) => (
            <button key={p._id} onClick={() => navigate(`/purchases/${p._id}`)} className="flex w-full flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-5 text-left transition hover:shadow-lg">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/15 text-accent-dark"><ShoppingCart className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold text-ink">{p.group?.title}</p><StatusBadge status={p.status} />{p.advanceInvoice && <AdvancePaymentStatus status={p.advanceInvoice.paymentStatus} />}</div>
                <p className="mt-1 text-xs text-muted">{p.vehicle?.manufacturer?.name} {p.vehicle?.model} · {p.dealer?.businessName}</p>
                <p className="mt-1 text-[11px] text-muted">Created {formatDate(p.createdAt)}</p>
              </div>
              <div className="text-right"><p className="text-lg font-extrabold text-ink">{formatINR(p.totalAmount, true)}</p><p className="text-[11px] text-muted">{p.quantity} unit</p></div>
              <ArrowRight className="h-4 w-4 text-muted" />
            </button>
          ))}
        </div>
      ) : <EmptyState icon={ShoppingCart} title="No purchases yet" description="Once a group selects a deal, you can initiate your individual purchase." action={<Button onClick={() => navigate('/app/groups')}>View my groups</Button>} />}
    </div>
  )
}
