import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ShoppingCart, Check } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import DataTable from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { formatINR, formatDate } from '../../lib/utils'

export default function DealerPurchasesPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const { data, isError, refetch } = useQuery({ queryKey: ['purchases', 'dealer', page], queryFn: () => api.get(`/purchases/dealer/list?page=${page}&limit=10`) })
  const confirm = useMutation({
    mutationFn: (id) => api.patch(`/purchases/${id}/confirm`, {}),
    onSuccess: () => { toast.success('Purchase confirmed'); queryClient.invalidateQueries({ queryKey: ['purchases'] }) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not confirm'),
  })

  const columns = [
    { key: 'group', header: 'Group / buyer', render: (r) => <div><p className="text-xs font-bold text-ink">{r.group?.title}</p><p className="text-[11px] text-muted">Buyer {r.buyer?.name || '—'}</p></div> },
    { key: 'vehicle', header: 'Vehicle', render: (r) => `${r.vehicle?.manufacturer?.name || ''} ${r.vehicle?.model || ''}` },
    { key: 'amount', header: 'Amount', render: (r) => <span className="font-bold text-ink">{formatINR(r.totalAmount, true)}</span> },
    { key: 'date', header: 'Created', render: (r) => formatDate(r.createdAt) },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions', header: 'Action', render: (r) => r.status === 'pending_dealer_confirmation' ? (
        <Button size="sm" variant="accent" loading={confirm.isPending && confirm.variables === r._id} onClick={(e) => { e.stopPropagation(); confirm.mutate(r._id) }}><Check className="h-3.5 w-3.5" /> Confirm</Button>
      ) : null,
    },
  ]

  return (
    <div>
      <PageHeader eyebrow="Orders" title="Purchases" description="Confirm buyer purchases. Our admins verify the uploaded proof of sale." />
      {isError ? <ErrorState onRetry={refetch} /> : (data?.data?.length || 0) > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <DataTable columns={columns} data={data.data} onRowClick={(r) => navigate(`/purchases/${r._id}`)} />
          <Pagination meta={data.meta} onPage={setPage} />
        </div>
      ) : <EmptyState icon={ShoppingCart} title="No purchases yet" description="Purchases against your selected offers will appear here." />}
    </div>
  )
}
