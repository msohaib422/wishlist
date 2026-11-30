import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Info } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Input, Textarea } from '../../../components/ui/Input'
import Button from '../../../components/ui/Button'

const schema = z.object({
  title: z.string().trim().min(6, 'Title must be at least 6 characters').max(140, 'Title is too long'),
  description: z.string().trim().max(1200, 'Description must be at most 1200 characters').optional().or(z.literal('')),
  city: z.string().trim().max(80, 'City is too long').optional().or(z.literal('')),
  state: z.string().trim().max(80, 'State is too long').optional().or(z.literal('')),
  joinDeadline: z.string().optional().or(z.literal('')),
  expectedPurchaseTimeframe: z.string().trim().max(200, 'Too long').optional().or(z.literal('')),
  targetSize: z.coerce.number().int('Whole number').min(5, 'Target membership must be at least 5').max(50, 'Target membership is at most 50').optional(),
  minMembers: z.coerce.number().int('Whole number').min(1, 'Minimum membership must be at least 1').max(50).optional(),
  maxCapacity: z.coerce.number().int('Whole number').min(1, 'Maximum capacity must be at least 1').max(50).optional(),
  additionalRequirements: z.string().trim().max(1200, 'Too long').optional().or(z.literal('')),
})

function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function GroupEditModal({ open, onOpenChange, group, activeMemberCount = 0, onSaved }) {
  const queryClient = useQueryClient()
  const [serverError, setServerError] = useState('')
  const editable = group?.editable || {}

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, dirtyFields },
    setError,
    clearErrors,
  } = useForm({ resolver: zodResolver(schema), defaultValues: {} })

  useEffect(() => {
    if (group && open) {
      reset({
        title: group.title || '',
        description: group.description || '',
        city: group.city || '',
        state: group.state || '',
        joinDeadline: toLocalInput(group.joinDeadline),
        expectedPurchaseTimeframe: group.expectedPurchaseTimeframe || '',
        targetSize: group.targetSize ?? 5,
        minMembers: group.minMembers ?? group.minimumMembers ?? group.targetSize ?? 5,
        maxCapacity: group.maxCapacity ?? group.targetSize ?? 5,
        additionalRequirements: group.additionalRequirements || '',
      })
      setServerError('')
      clearErrors()
    }
  }, [group, open, reset, clearErrors])

  const save = useMutation({
    mutationFn: (values) => {
      // only send CHANGED + editable fields; never send status/vehicle/createdBy
      const payload = {}
      for (const k of Object.keys(values)) {
        if (!dirtyFields[k]) continue
        if (k === 'joinDeadline' && !editable.joinDeadline) continue
        if (k === 'targetSize' && !editable.targetSize) continue
        if (k === 'minMembers' && !editable.minMembers) continue
        if (k === 'maxCapacity' && !editable.maxCapacity) continue
        payload[k] = values[k]
      }
      if (payload.joinDeadline) payload.joinDeadline = new Date(payload.joinDeadline).toISOString()
      else delete payload.joinDeadline
      return api.patch(`/admin/groups/${group._id}`, payload)
    },
    onSuccess: () => {
      toast.success('Group updated')
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] })
      queryClient.invalidateQueries({ queryKey: ['admin-group', group._id] })
      queryClient.invalidateQueries({ queryKey: ['admin-group-members', group._id] })
      onSaved?.()
      onOpenChange(false)
    },
    onError: (e) => {
      const details = e.response?.data?.details || []
      setServerError(e.response?.data?.message || 'Could not save changes')
      for (const d of details) {
        const field = d.field
        if (field && schema.shape[field]) setError(field, { type: 'server', message: d.messages?.[0] || 'Invalid value' })
      }
      toast.error(e.response?.data?.message || 'Could not save changes')
    },
  })

  const memberFloor = Math.max(activeMemberCount || 0, 1)

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={group ? `Edit — ${group.title}` : 'Edit group'}
      size="lg"
      dismissible
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="admin-group-edit-form" loading={save.isPending} disabled={!isDirty || save.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="admin-group-edit-form" onSubmit={handleSubmit((v) => {
        // only enforce future-deadline when the field was actually edited + editable
        if (editable.joinDeadline !== false && dirtyFields.joinDeadline && v.joinDeadline && new Date(v.joinDeadline).getTime() <= Date.now()) {
          setError('joinDeadline', { type: 'manual', message: 'Joining deadline must be in the future for a recruiting group' })
          return
        }
        save.mutate(v)
      })} className="space-y-4" noValidate>
        {serverError && (
          <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">
            {serverError}
          </div>
        )}

        <Input
          label="Group title"
          error={errors.title?.message}
          disabled={editable.title === false}
          hint={editable.title === false ? 'Cannot be edited in the current state' : 'At least 6 characters'}
          {...register('title')}
        />

        <Textarea label="Description" rows={3} error={errors.description?.message} {...register('description')} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Preferred city" error={errors.city?.message} {...register('city')} />
          <Input label="State" error={errors.state?.message} {...register('state')} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-soft">Joining deadline</span>
            <input
              type="datetime-local"
              disabled={editable.joinDeadline === false}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-60"
              {...register('joinDeadline')}
            />
            {errors.joinDeadline?.message && <span className="mt-1 block text-xs text-danger">{errors.joinDeadline.message}</span>}
            {editable.joinDeadline === false && (
              <span className="mt-1 block text-xs text-muted">Can only be changed while the group is recruiting.</span>
            )}
          </label>

          <Input
            label="Expected purchase timeframe"
            placeholder="e.g. Within 2 weeks of selection"
            error={errors.expectedPurchaseTimeframe?.message}
            {...register('expectedPurchaseTimeframe')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Target membership"
            type="number"
            min={memberFloor >= 5 ? memberFloor : 5}
            max={50}
            step={1}
            disabled={editable.targetSize === false}
            error={errors.targetSize?.message}
            hint={editable.targetSize === false ? 'Can only be changed while recruiting.' : `Cannot be reduced below current membership (${activeMemberCount}).`}
            {...register('targetSize')}
          />
          <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-2.5">
            <p className="text-xs font-semibold text-ink-soft">Current membership</p>
            <p className="mt-1 text-sm font-bold text-ink">{activeMemberCount} member{activeMemberCount === 1 ? '' : 's'}</p>
            <p className="mt-0.5 text-xs text-muted">Capacity cannot drop below current membership.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Minimum membership"
            type="number"
            min={1}
            max={50}
            step={1}
            disabled={editable.minMembers === false}
            error={errors.minMembers?.message}
            hint="Minimum members required to proceed. Cannot exceed target."
            {...register('minMembers')}
          />
          <Input
            label="Maximum capacity"
            type="number"
            min={1}
            max={50}
            step={1}
            disabled={editable.maxCapacity === false}
            error={errors.maxCapacity?.message}
            hint={`Cannot be reduced below current membership (${activeMemberCount}).`}
            {...register('maxCapacity')}
          />
        </div>

        <Textarea label="Additional requirements" rows={3} error={errors.additionalRequirements?.message} {...register('additionalRequirements')} />

        {/* immutable / lifecycle-locked fields — shown disabled with explanation */}
        <div className="rounded-xl border border-line bg-canvas/50 p-4">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
            <div className="space-y-2 text-xs text-muted">
              <p><span className="font-semibold text-ink-soft">Vehicle cannot be changed here.</span> {group?.vehicle ? `${group.vehicle.manufacturer?.name || ''} ${group.vehicle.model || ''} ${group.vehicle.variant || ''}`.trim() : ''} Changing vehicle/variant after quotations exist is not permitted.</p>
              <p><span className="font-semibold text-ink-soft">Status cannot be set manually.</span> Group status changes only through lifecycle transitions or Force Cancel.</p>
              <p><span className="font-semibold text-ink-soft">Quotations, votes and purchases are immutable</span> and are not editable through this form.</p>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  )
}
