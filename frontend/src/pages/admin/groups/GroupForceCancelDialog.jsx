import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ShieldAlert } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Textarea } from '../../../components/ui/Input'
import Button from '../../../components/ui/Button'

export default function GroupForceCancelDialog({ open, onOpenChange, group, onCancelled }) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [touched, setTouched] = useState(false)

  const reset = () => { setReason(''); setConfirmed(false); setTouched(false) }

  const cancel = useMutation({
    mutationFn: () => api.post(`/admin/groups/${group._id}/cancel`, { reason: reason.trim() }),
    onSuccess: () => {
      toast.success('Group force-cancelled. Members have been notified.')
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] })
      queryClient.invalidateQueries({ queryKey: ['admin-group', group._id] })
      queryClient.invalidateQueries({ queryKey: ['admin-group-activity', group._id] })
      onCancelled?.()
      onOpenChange(false)
      reset()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel group'),
  })

  if (!group) return null

  const reasonValid = reason.trim().length >= 3
  const canSubmit = reasonValid && confirmed && !cancel.isPending

  return (
    <Modal
      open={open}
      onOpenChange={(v) => { onOpenChange(v); if (!v) reset() }}
      title="Force cancel group?"
      size="sm"
      dismissible
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="danger" loading={cancel.isPending} disabled={!canSubmit} onClick={() => cancel.mutate()}>
            <ShieldAlert className="h-4 w-4" /> Force cancel group
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{group.title}</p>
            <p className="mt-0.5 text-xs text-ink-soft">
              <span className="font-semibold text-danger">This group will be terminated.</span> It can no longer accept members,
              quotations, voting or new purchases. Affected users will be notified.
            </p>
          </div>
        </div>

        <ul className="space-y-1.5 text-xs text-ink-soft">
          <li>• Status is set to <span className="font-semibold text-ink">Cancelled</span> using existing lifecycle conventions.</li>
          <li>• Membership, quotations, revisions, voting, purchase and transaction history are all preserved.</li>
          <li>• Nothing is deleted; no financial or purchase safeguards are bypassed.</li>
          <li>• The cancellation reason, administrator and timestamp are recorded in the administrative activity history.</li>
        </ul>

        <Textarea
          label="Administrative cancellation reason (required)"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="Explain why this group must no longer continue operating…"
          error={touched && !reasonValid ? 'A cancellation reason of at least 3 characters is required.' : undefined}
        />

        <label className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas/60 px-4 py-3 text-xs text-ink-soft">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-line text-accent focus:ring-accent/30"
          />
          I understand this terminates the group and cannot be undone. I confirm force cancellation.
        </label>
      </div>
    </Modal>
  )
}
