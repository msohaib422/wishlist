import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, Trash2 } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'
import { titleCase } from '../../../lib/utils'

export default function ReportDeleteDialog({ open, onOpenChange, report, onDeleted }) {
  const queryClient = useQueryClient()

  const remove = useMutation({
    mutationFn: () => api.delete(`/reviews/admin/reports/${report._id}`),
    onSuccess: () => {
      // Remove from the cached list immediately, then refresh.
      queryClient.setQueriesData({ queryKey: ['admin-reports'] }, (old) => old?.data ? {
        ...old,
        data: old.data.filter((r) => r._id !== report._id),
      } : old)
      toast.success('Report deleted')
      queryClient.invalidateQueries()
      onDeleted?.()
      onOpenChange(false)
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete report'),
  })

  if (!report) return null

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Delete report?"
      size="sm"
      dismissible
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
            <Trash2 className="h-4 w-4" /> Delete report
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{titleCase(report.reason)} · {titleCase(report.targetType)}</p>
            <p className="mt-0.5 text-xs text-muted">This report will be permanently removed.</p>
          </div>
        </div>
        <p className="line-clamp-3 text-xs leading-relaxed text-ink-soft">{report.description}</p>
        <p className="text-xs text-muted">This action is recorded in the administrative activity history.</p>
      </div>
    </Modal>
  )
}
