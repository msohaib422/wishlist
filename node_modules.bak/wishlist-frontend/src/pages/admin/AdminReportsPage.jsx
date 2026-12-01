import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Flag } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate, titleCase } from '../../lib/utils'

const STATUSES = ['open', 'investigating', 'resolved', 'dismissed']

export default function AdminReportsPage() {
  const queryClient = useQueryClient()
  const [handling, setHandling] = useState(null)
  const { register, handleSubmit, reset } = useForm({ defaultValues: { status: 'investigating' } })
  const update = useMutation({
    mutationFn: (values) => api.patch(`/reviews/admin/reports/${handling._id}`, values),
    onSuccess: () => { toast.success('Report updated'); setHandling(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update'),
  })
  const columns = [
    { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs font-bold text-ink">{titleCase(r.reason)}</span> },
    { key: 'target', header: 'Target', render: (r) => `${r.targetType} · ${String(r.targetId).slice(-8)}` },
    { key: 'reporter', header: 'Reporter', render: (r) => <div><p className="text-xs font-semibold text-ink">{r.reporter?.name || '—'}</p><p className="text-[11px] text-muted">{r.reporter?.email || ''}</p></div> },
    { key: 'description', header: 'Details', render: (r) => <span className="line-clamp-1 text-[11px] text-muted">{r.description}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Filed', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="Trust & safety" title="Complaints & disputes" description="Triage user reports and record resolutions."
        queryKey="admin-reports" endpoint="/reviews/admin/reports" searchPlaceholder="Search reports…"
        filters={[{ key: 'status', label: 'All statuses', options: STATUSES }]}
        columns={columns} rowActions={(r) => ['open', 'investigating'].includes(r.status) ? <button onClick={() => { setHandling(r); reset({ status: r.status, reason: r.resolution || '' }) }} className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-accent-dark"><Flag className="h-3.5 w-3.5" /> Handle</button> : <span className="text-[11px] text-muted">Completed</span>} />
      <Modal open={Boolean(handling)} onOpenChange={(v) => !v && setHandling(null)} title="Handle report" size="sm"
        footer={<><Button variant="ghost" onClick={() => setHandling(null)}>Cancel</Button><Button loading={update.isPending} onClick={handleSubmit((v) => update.mutate(v))}>Update</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="rounded-xl bg-canvas p-3 text-xs leading-relaxed text-muted">
            <p className="font-semibold text-ink">{titleCase(handling?.reason)} · {titleCase(handling?.targetType)}</p>
            <p className="mt-2 break-all">Target ID: {handling?.targetId}</p>
            <p className="mt-2">{handling?.description}</p>
          </div>
          <Select label="Status" {...register('status')}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
          <Textarea label="Resolution note" rows={3} {...register('reason')} placeholder="Enter resolution note" />
        </form>
      </Modal>
    </>
  )
}
