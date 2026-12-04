import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { ClipboardList, MapPin, Clock, UsersRound, Plus } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Progress } from '../../components/ui/Misc'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Input, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatINR, timeLeft, getErrorMessage, getFieldErrors } from '../../lib/utils'

const offerSchema = z.object({
  pricePerUnit: z.coerce.number().min(1),
  discount: z.coerce.number().min(0).default(0),
  finalPrice: z.coerce.number().min(1),
  onRoadPrice: z.coerce.number().min(0).optional().or(z.literal('')),
  deliveryDays: z.coerce.number().min(0).max(365),
  validityDays: z.coerce.number().min(1).max(90).default(7),
  warranty: z.string().optional(),
  freeServices: z.string().optional(),
  message: z.string().optional(),
  termsAndConditions: z.string().optional(),
})

function SubmitOfferModal({ group, onClose }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(offerSchema),
    defaultValues: { pricePerUnit: group?.vehicle?.exShowroomPrice || '', finalPrice: group?.vehicle?.exShowroomPrice || '', validityDays: 7, deliveryDays: 15 },
  })
  const submit = useMutation({
    mutationFn: (values) => api.post(`/offers/groups/${group._id}`, values),
    onSuccess: () => { toast.success('Quotation submitted'); queryClient.invalidateQueries({ queryKey: ['offers'] }); onClose(); navigate('/dealer/offers') },
    onError: (e) => {
      const details = getFieldErrors(e)
      if (Array.isArray(details)) {
        details.forEach(({ field, messages }) => {
          if (field && messages?.length) setError(field, { message: messages[0] })
        })
      }
      toast.error(getErrorMessage(e) || 'Could not submit quotation')
    },
  })
  return (
    <Modal open={Boolean(group)} onOpenChange={(v) => !v && onClose()} title="Submit a quotation" description={group?.title} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button form="offer-form" type="submit" loading={isSubmitting || submit.isPending}>Submit quotation</Button></>}>
      <form id="offer-form" onSubmit={handleSubmit((v) => submit.mutate({ ...v, onRoadPrice: v.onRoadPrice || undefined }))} className="grid gap-4 sm:grid-cols-2">
        <Input label="Price per unit (Rs.)" type="number" {...register('pricePerUnit')} error={errors.pricePerUnit?.message} placeholder="Enter price per unit" />
        <Input label="Final group price (Rs.)" type="number" {...register('finalPrice')} error={errors.finalPrice?.message} placeholder="Enter final group price" />
        <Input label="Discount (Rs.)" type="number" {...register('discount')} placeholder="Enter discount amount" />
        <Input label="On-road price (Rs., optional)" type="number" {...register('onRoadPrice')} placeholder="Enter on-road price" />
        <Input label="Delivery (days)" type="number" {...register('deliveryDays')} error={errors.deliveryDays?.message} placeholder="Enter delivery days" />
        <Input label="Validity (days)" type="number" {...register('validityDays')} error={errors.validityDays?.message} placeholder="Enter validity days" />
        <Input label="Warranty" placeholder="e.g. 3 years" {...register('warranty')} />
        <Input label="Free services" {...register('freeServices')} placeholder="Enter free services" />
        <div className="sm:col-span-2"><Textarea label="Message to the group" rows={2} {...register('message')} placeholder="Enter a message to the group" /></div>
        <div className="sm:col-span-2"><Textarea label="Terms & conditions" rows={2} {...register('termsAndConditions')} placeholder="Enter terms and conditions" /></div>
        <p className="text-[11px] text-muted sm:col-span-2">Every submission creates an immutable revision. You can revise until the quotation window closes.</p>
      </form>
    </Modal>
  )
}

export default function EligibleGroupsPage() {
  const [selected, setSelected] = useState(null)
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['offers', 'eligible'],
    queryFn: () => api.get('/offers/eligible'),
    refetchInterval: 15000,
  })
  const groups = data?.data?.items || []

  return (
    <div>
      <PageHeader eyebrow="Sales pipeline" title="Eligible groups" description="Locked groups actively seeking quotations from verified dealerships." />
      <VerificationRequiredNotice />
      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : groups.length ? (
        <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <div key={g._id} className="flex flex-col rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent-dark"><ClipboardList className="h-5 w-5" /></span>
                <span className="text-[11px] font-semibold text-accent-dark">{g.timeLeftHours}h left</span>
              </div>
              <h3 className="mt-4 text-sm font-bold leading-snug text-ink">{g.title}</h3>
              <p className="mt-1 text-xs text-muted">{g.vehicle?.manufacturer?.name} {g.vehicle?.model} · {g.vehicle?.variant}</p>
              <p className="mt-1 text-xs font-semibold text-ink">{formatINR(g.vehicle?.exShowroomPrice, true)} <span className="font-normal text-muted">ex-showroom</span></p>
              <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
                {g.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{g.city}</span>}
                <span className="inline-flex items-center gap-1"><UsersRound className="h-3.5 w-3.5" />{g.memberCount} buyers</span>
                <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{timeLeft(g.quoteDeadline || g.joinDeadline)}</span>
              </div>
              <Progress className="mt-4" value={g.progressPercent || 0} label="Group filled" />
              <Button className="mt-5 w-full" variant={g.alreadyOffered ? 'outline' : 'accent'} disabled={g.alreadyOffered || g.status !== 'locked'} onClick={() => setSelected(g)}>
                {g.alreadyOffered ? 'Quotation submitted' : <><Plus className="h-4 w-4" /> Submit quotation</>}
              </Button>
            </div>
          ))}
        </div>
      ) : <EmptyState icon={ClipboardList} title="No eligible groups right now" description="Groups appear here once they reach their target and lock for quotations. This list refreshes automatically." />}
      {selected && <SubmitOfferModal group={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
