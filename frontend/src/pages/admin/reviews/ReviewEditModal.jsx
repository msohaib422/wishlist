import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Input, Select, Textarea } from '../../../components/ui/Input'
import Button from '../../../components/ui/Button'
import { getErrorMessage } from '../../../lib/utils'

const schema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().max(140, 'Title is too long').optional(),
  comment: z.string().trim().min(5, 'At least 5 characters').max(2000, 'At most 2000 characters'),
})

export default function ReviewEditModal({ open, onOpenChange, review, onSaved }) {
  const queryClient = useQueryClient()
  const {
    register, handleSubmit, reset, setError,
    formState: { errors, isDirty },
  } = useForm({ resolver: zodResolver(schema), defaultValues: {} })

  useEffect(() => {
    if (review && open) {
      reset({ rating: review.rating ?? 5, title: review.title || '', comment: review.comment || '' })
    }
  }, [review, open, reset])

  const save = useMutation({
    mutationFn: (values) => api.patch(`/reviews/admin/${review._id}`, values),
    onSuccess: () => {
      toast.success('Review updated')
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] })
      queryClient.invalidateQueries({ queryKey: ['admin-review', review._id] })
      onSaved?.()
      onOpenChange(false)
    },
    onError: (e) => {
      toast.error(getErrorMessage(e))
      for (const d of e.response?.data?.details || []) {
        if (d.field && schema.shape[d.field]) setError(d.field, { type: 'server', message: d.messages?.[0] || 'Invalid value' })
      }
    },
  })

  if (!review) return null

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Edit — ${review.title || 'Buyer review'}`}
      size="md"
      dismissible={false}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="admin-review-edit-form" loading={save.isPending} disabled={!isDirty || save.isPending}>Save changes</Button>
        </>
      }
    >
      <form id="admin-review-edit-form" className="grid gap-4" onSubmit={handleSubmit((values) => save.mutate(values))}>
        <Select label="Rating" error={errors.rating?.message} {...register('rating')}>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>)}
        </Select>
        <Input label="Title (optional)" error={errors.title?.message} maxLength={140} placeholder="Short summary" {...register('title')} />
        <Textarea label="Comment" rows={5} error={errors.comment?.message} placeholder="Review comment" {...register('comment')} />
      </form>
    </Modal>
  )
}
