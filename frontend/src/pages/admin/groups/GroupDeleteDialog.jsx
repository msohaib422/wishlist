import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, Archive } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import Button from '../../../components/ui/Button'

export default function GroupDeleteDialog({ open, onOpenChange, group, onDeleted }) {
  const queryClient = useQueryClient()

  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/groups/${group._id}`),
    onSuccess: () => {
      toast.success('Group archived. Historical records are preserved.')
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] })
      queryClient.invalidateQueries({ queryKey: ['admin-group', group._id] })
      onDeleted?.()
      onOpenChange(false)
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete group'),
  })

  if (!group) return null

  const assoc = group.associatedRecords || {}

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Delete group?"
      size="sm"
      dismissible
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
            <Archive className="h-4 w-4" /> Delete group
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{group.title}</p>
            <p className="mt-0.5 text-xs text-muted">This action removes the group from all operational listings.</p>
          </div>
        </div>

        <ul className="space-y-1.5 text-xs text-ink-soft">
          <li>• Uses <span className="font-semibold text-ink">safe archival (soft deletion)</span> — the group record is not hard-deleted.</li>
          <li>• All historical records are preserved: memberships, messages, quotations &amp; revisions, votes, purchases, financial records and audit trail.</li>
          <li>• Nothing related is cascade-deleted. The group can no longer receive new participation.</li>
          <li>• This action is recorded in the administrative activity history.</li>
        </ul>

        {(assoc.members || assoc.offers || assoc.votes || assoc.purchases || assoc.billing) ? (
          <div className="rounded-xl border border-line bg-canvas/60 px-4 py-3 text-xs text-muted">
            Preserved on delete:{' '}
            <span className="font-semibold text-ink">{assoc.members || 0}</span> members ·{' '}
            <span className="font-semibold text-ink">{assoc.offers || 0}</span> quotations ·{' '}
            <span className="font-semibold text-ink">{assoc.votes || 0}</span> votes ·{' '}
            <span className="font-semibold text-ink">{assoc.purchases || 0}</span> purchases ·{' '}
            <span className="font-semibold text-ink">{assoc.billing || 0}</span> financial records
          </div>
        ) : null}

        <p className="text-xs text-muted">
          To terminate an active group instead of archiving it, use <span className="font-semibold text-ink">Force Cancel</span>.
        </p>
      </div>
    </Modal>
  )
}
