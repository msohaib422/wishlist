import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate, formatINR } from '../../lib/utils'

const STATUSES = ['forming', 'locked', 'voting', 'deal_selected', 'completed', 'expired', 'cancelled', 'no_deal']

export default function AdminGroupsPage() {
  const queryClient = useQueryClient()
  const [cancelling, setCancelling] = useState(null)
  const { register, handleSubmit, reset } = useForm()
  const cancel = useMutation({
    mutationFn: (values) => api.post(`/admin/groups/${cancelling._id}/cancel`, values),
    onSuccess: () => { toast.success('Group cancelled'); setCancelling(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel'),
  })
  const columns = [
    { key: 'title', header: 'Group', render: (r) => <div><p className="text-xs font-bold text-ink">{r.title}</p><p className="text-[11px] text-muted">by {r.createdBy?.name}</p></div> },
    { key: 'vehicle', header: 'Vehicle', render: (r) => `${r.vehicle?.manufacturer?.name || ''} ${r.vehicle?.model || ''}` },
    { key: 'size', header: 'Members', render: (r) => `${r.memberCount}/${r.targetSize}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'created', header: 'Created', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="Marketplace" title="Group management" description="Monitor buying groups and force-cancel groups that violate policy."
        queryKey="admin-groups" endpoint="/admin/groups"
        filters={[{ key: 'status', label: 'All statuses', options: STATUSES }]}
        columns={columns} rowActions={(r) => !['completed', 'cancelled', 'no_deal', 'expired'].includes(r.status) ? (
          <button onClick={() => { setCancelling(r); reset({ reason: '' }) }} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger"><Ban className="h-4 w-4" /></button>
        ) : null} />
      <ConfirmDialog open={Boolean(cancelling)} onOpenChange={(v) => !v && setCancelling(null)} title="Force-cancel this group?" description="All members will be notified. This cannot be undone." confirmLabel="Cancel group" destructive loading={cancel.isPending} onConfirm={handleSubmit((v) => cancel.mutate(v))}>
        <Textarea label="Reason" rows={3} {...register('reason')} placeholder="Enter reason" />
      </ConfirmDialog>
    </>
  )
}
