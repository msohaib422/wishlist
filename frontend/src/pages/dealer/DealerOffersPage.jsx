import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { GitCompareArrows, Pencil, Eye, Ban } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { StatusBadge } from '../../components/ui/Badge'
import DataTable from '../../components/ui/DataTable'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { Input, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { formatINR, formatDate } from '../../lib/utils'

const reviseSchema = z.object({
  pricePerUnit: z.coerce.number().min(1),
  finalPrice: z.coerce.number().min(1),
  discount: z.coerce.number().min(0).default(0),
  deliveryDays: z.coerce.number().min(0),
  validityDays: z.coerce.number().min(1).max(90),
  changeReason: z.string().optional(),
})

function ReviseModal({ offer, onClose }) {
  const queryClient = useQueryClient()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(reviseSchema),
    defaultValues: {
      pricePerUnit: offer?.pricePerUnit, finalPrice: offer?.finalPrice, discount: offer?.discount || 0,
      deliveryDays: offer?.deliveryDays, validityDays: offer?.validityDays || 7,
    },
  })
  const revise = useMutation({
    mutationFn: (values) => api.patch(`/offers/${offer._id}/revise`, values),
    onSuccess: () => { toast.success('Quotation revised'); queryClient.invalidateQueries({ queryKey: ['offers'] }); onClose() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not revise'),
  })
  return (
    <Modal open={Boolean(offer)} onOpenChange={(v) => !v && onClose()} title="Revise quotation" description={`Version ${(offer?.revisionCount || 0) + 2} will be saved to history.`} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button form="revise-form" type="submit" loading={isSubmitting || revise.isPending}>Save revision</Button></>}>
      <form id="revise-form" onSubmit={handleSubmit((v) => revise.mutate(v))} className="grid gap-4 sm:grid-cols-2">
        <Input label="Price per unit" type="number" {...register('pricePerUnit')} error={errors.pricePerUnit?.message} placeholder="Enter price per unit" />
        <Input label="Final group price" type="number" {...register('finalPrice')} error={errors.finalPrice?.message} placeholder="Enter final group price" />
        <Input label="Discount" type="number" {...register('discount')} placeholder="Enter discount" />
        <Input label="Delivery (days)" type="number" {...register('deliveryDays')} placeholder="Enter delivery days" />
        <Input label="Validity (days)" type="number" {...register('validityDays')} placeholder="Enter validity days" />
        <div className="sm:col-span-2"><Textarea label="Reason for change" rows={2} {...register('changeReason')} placeholder="Enter reason for change" /></div>
      </form>
    </Modal>
  )
}

export default function DealerOffersPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [revising, setRevising] = useState(null)
  const [withdrawing, setWithdrawing] = useState(null)
  const { data, isError, refetch } = useQuery({ queryKey: ['offers', 'mine', page], queryFn: () => api.get(`/offers/mine?page=${page}&limit=10`) })
  const withdraw = useMutation({
    mutationFn: (id) => api.post(`/offers/${id}/withdraw`),
    onSuccess: () => { toast.success('Offer withdrawn'); setWithdrawing(null); queryClient.invalidateQueries({ queryKey: ['offers'] }) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not withdraw'),
  })

  const columns = [
    { key: 'group', header: 'Group', render: (r) => <div><p className="text-xs font-bold text-ink">{r.group?.title}</p><p className="text-[11px] text-muted">{r.group?.vehicle?.manufacturer?.name} {r.group?.vehicle?.model}</p></div> },
    { key: 'price', header: 'Final price', render: (r) => <span className="font-bold text-ink">{formatINR(r.finalPrice, true)}</span> },
    { key: 'delivery', header: 'Delivery', render: (r) => `${r.deliveryDays} days` },
    { key: 'revision', header: 'Version', render: (r) => `v${(r.revisionCount || 0) + 1}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'created', header: 'Submitted', render: (r) => formatDate(r.createdAt) },
    {
      key: 'actions', header: 'Actions', render: (r) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); navigate(`/groups/${r.group?._id}/offers`) }} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink" title="View"><Eye className="h-4 w-4" /></button>
          {['active', 'expired'].includes(r.status) && <button onClick={(e) => { e.stopPropagation(); setRevising(r) }} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-accent-dark" title="Revise"><Pencil className="h-4 w-4" /></button>}
          {['active', 'expired'].includes(r.status) && <button onClick={(e) => { e.stopPropagation(); setWithdrawing(r) }} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger" title="Withdraw"><Ban className="h-4 w-4" /></button>}
        </div>
      ),
    },
  ]

  return (
    <div>
      <PageHeader eyebrow="Sales" title="My quotations" description="Track, revise and withdraw your submissions. History is preserved for every version." />
      <VerificationRequiredNotice />
      {isError ? <ErrorState onRetry={refetch} /> : (data?.data?.length || 0) > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <DataTable columns={columns} data={data.data} onRowClick={(r) => navigate(`/groups/${r.group?._id}/offers`)} />
          <Pagination meta={data.meta} onPage={setPage} />
        </div>
      ) : <EmptyState icon={GitCompareArrows} title="No quotations yet" description="Find eligible groups and submit your first quotation." />}
      {revising && <ReviseModal offer={revising} onClose={() => setRevising(null)} />}
      <ConfirmDialog open={Boolean(withdrawing)} onOpenChange={(v) => !v && setWithdrawing(null)} title="Withdraw this quotation?" description="The group will no longer see this offer. This cannot be undone." confirmLabel="Withdraw" destructive loading={withdraw.isPending} onConfirm={() => withdraw.mutate(withdrawing._id)} />
    </div>
  )
}
