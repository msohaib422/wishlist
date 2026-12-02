import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate, titleCase } from '../../lib/utils'
import ReportActionsMenu from './reports/ReportActionsMenu'
import ReportDetailsModal from './reports/ReportDetailsModal'
import ReportDeleteDialog from './reports/ReportDeleteDialog'

const STATUSES = ['open', 'investigating', 'resolved', 'dismissed']

export default function AdminReportsPage() {
  const queryClient = useQueryClient()
  const [handling, setHandling] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const { register, handleSubmit, reset } = useForm({ defaultValues: { status: 'investigating' } })

  const update = useMutation({
    mutationFn: ({ id, values }) => api.patch(`/reviews/admin/reports/${id}`, values),
    onSuccess: (_, { id, values }) => {
      // Reflect the new status in the cached rows immediately so the menu updates at once.
      queryClient.setQueriesData({ queryKey: ['admin-reports'] }, (old) => old?.data ? {
        ...old,
        data: old.data.map((r) => r._id === id ? {
          ...r,
          status: values.status,
          resolution: values.reason !== undefined ? values.reason : r.resolution,
          resolvedAt: ['resolved', 'dismissed'].includes(values.status) ? new Date().toISOString() : null,
        } : r),
      } : old)
      toast.success('Report updated'); setHandling(null); queryClient.invalidateQueries()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update'),
  })

  const openHandling = (report, status, mode) => {
    setHandling({ report, mode })
    reset({ status, reason: report.resolution || '' })
  }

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
        columns={columns}
        rowActionsClassName="text-right"
        rowActions={(r) => (
          <ReportActionsMenu
            report={r}
            onView={setViewing}
            onEdit={(report) => openHandling(report, report.status, 'edit')}
            onHandle={(report) => openHandling(report, 'resolved', 'handle')}
            onReopen={(report) => update.mutate({ id: report._id, values: { status: 'open' } })}
            onDelete={setDeleting}
          />
        )} />

      <ReportDetailsModal open={Boolean(viewing)} onOpenChange={(v) => !v && setViewing(null)} report={viewing} />

      <ReportDeleteDialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} report={deleting} />

      <Modal open={Boolean(handling)} onOpenChange={(v) => !v && setHandling(null)} title={handling?.mode === 'edit' ? 'Edit report' : 'Handle report'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setHandling(null)}>Cancel</Button><Button loading={update.isPending} onClick={handleSubmit((v) => update.mutate({ id: handling.report._id, values: v }))}>Update</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="rounded-xl bg-canvas p-3 text-xs leading-relaxed text-muted">
            <p className="font-semibold text-ink">{titleCase(handling?.report?.reason)} · {titleCase(handling?.report?.targetType)}</p>
            <p className="mt-2 break-all">Target ID: {handling?.report?.targetId}</p>
            <p className="mt-2">{handling?.report?.description}</p>
          </div>
          <Select label="Status" {...register('status')}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
          <Textarea label="Resolution note" rows={3} {...register('reason')} placeholder="Enter resolution note" />
        </form>
      </Modal>
    </>
  )
}
