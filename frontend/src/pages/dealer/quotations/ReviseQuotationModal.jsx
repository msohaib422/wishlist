import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, History, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../../lib/api'
import Button from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Input, Select, Textarea } from '../../../components/ui/Input'
import { currentVersion, quotationMoneyExact, groupReference, revisionRule } from './shared'
import { getErrorMessage, getFieldErrors } from '../../../lib/utils'

const emptyToUndefined = (v) => (v === '' || v === null || v === undefined ? undefined : v)

const schema = z.object({
  pricePerUnit: z.coerce.number().min(1, 'Enter a valid price per unit'),
  finalPrice: z.coerce.number().min(1, 'Enter the final price per unit'),
  discount: z.coerce.number().min(0).default(0),
  onRoadPrice: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  deliveryCharges: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  deliveryDays: z.coerce.number().int().min(0).max(365),
  validityDays: z.coerce.number().int().min(1).max(90),
  availability: z.enum(['in_stock', 'limited_stock', 'factory_order', 'booking_required', 'awaiting_manufacturer_confirmation', 'unavailable', 'unspecified']),
  estimatedDeliveryTimeframe: z.string().max(200).optional(),
  warranty: z.string().max(200).optional(),
  freeServices: z.string().max(200).optional(),
  message: z.string().max(1000).optional(),
  termsAndConditions: z.string().max(4000).optional(),
  changeReason: z.string().trim().min(3, 'Explain what changed (at least 3 characters)').max(500),
}).refine((v) => v.finalPrice <= v.pricePerUnit, {
  path: ['finalPrice'], message: 'Final price cannot exceed price per unit',
})

const AVAILABILITY = [
  ['in_stock', 'In stock'], ['limited_stock', 'Limited stock'], ['factory_order', 'Factory order'],
  ['booking_required', 'Booking required'], ['awaiting_manufacturer_confirmation', 'Awaiting manufacturer confirmation'],
  ['unavailable', 'Unavailable'], ['unspecified', 'Not specified'],
]

const MONEY_FIELDS = ['pricePerUnit', 'finalPrice', 'discount', 'onRoadPrice', 'deliveryCharges']
const FIELD_LABELS = {
  pricePerUnit: 'Price per unit', finalPrice: 'Final price', discount: 'Discount',
  onRoadPrice: 'On-road price', deliveryCharges: 'Delivery charges', deliveryDays: 'Delivery (days)',
  validityDays: 'Validity (days)', availability: 'Availability', estimatedDeliveryTimeframe: 'Delivery timeframe',
  warranty: 'Warranty', freeServices: 'Free services', message: 'Dealer notes', termsAndConditions: 'Terms & conditions',
}

function display(value, field, currency) {
  if (value == null || value === '') return '—'
  if (MONEY_FIELDS.includes(field)) return quotationMoneyExact(value, currency)
  if (field === 'availability') return AVAILABILITY.find(([v]) => v === value)?.[1] || value
  return String(value)
}

export default function ReviseQuotationModal({ offer, onClose }) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState('form')
  const rule = revisionRule(offer)
  const currency = offer?.currency || 'PKR'
  const {
    register, handleSubmit, watch, setError, reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      pricePerUnit: offer?.pricePerUnit,
      finalPrice: offer?.finalPrice,
      discount: offer?.discount || 0,
      onRoadPrice: offer?.onRoadPrice ?? '',
      deliveryCharges: offer?.deliveryCharges ?? '',
      deliveryDays: offer?.deliveryDays,
      validityDays: offer?.validityDays || 7,
      availability: offer?.availability || 'unspecified',
      estimatedDeliveryTimeframe: offer?.estimatedDeliveryTimeframe || '',
      warranty: offer?.warranty || '',
      freeServices: offer?.freeServices || '',
      message: offer?.message || '',
      termsAndConditions: offer?.termsAndConditions || '',
      changeReason: '',
    },
  })

  const revise = useMutation({
    mutationFn: (values) => api.patch(`/offers/${offer._id}/revise`, values),
    onSuccess: () => {
      toast.success(`Quotation revised — version ${currentVersion({ ...offer, revisionCount: (offer.revisionCount || 0) + 1 })} saved`)
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      onClose?.()
    },
    onError: (e) => {
      const details = getFieldErrors(e)
      if (Array.isArray(details)) details.forEach(({ field, messages }) => {
        if (field && messages?.length) setError(field, { message: messages[0] })
      })
      toast.error(getErrorMessage(e) || 'Could not save revision')
    },
  })

  const values = watch()
  const changes = useMemo(() => {
    if (!offer) return []
    return Object.keys(FIELD_LABELS).filter((field) => {
      const current = offer[field] ?? ''
      const next = values[field] ?? ''
      return String(current) !== String(next)
    }).map((field) => ({
      field, label: FIELD_LABELS[field],
      from: display(offer[field] ?? '', field, currency),
      to: display(values[field] ?? '', field, currency),
    }))
  }, [offer, values, currency])

  const close = () => { onClose?.(); setTimeout(() => { reset(); setStep('form') }, 200) }

  return (
    <Modal
      open={Boolean(offer)}
      onOpenChange={(open) => !open && close()}
      title={step === 'review' ? 'Confirm revision' : 'Revise quotation'}
      description={offer ? `${groupReference(offer.group?._id)} · current version v${currentVersion(offer)}` : undefined}
      size="lg"
      footer={rule.allowed ? (
        step === 'form' ? (
          <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="accent" onClick={handleSubmit(() => setStep('review'))} loading={isSubmitting}>
              Review changes <ArrowRight className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setStep('form')}><ArrowLeft className="h-4 w-4" /> Back</Button>
            <Button variant="accent" loading={revise.isPending} onClick={handleSubmit((v) => revise.mutate(v))}>
              <History className="h-4 w-4" /> Save as v{currentVersion(offer) + 1}
            </Button>
          </>
        )
      ) : <Button variant="ghost" onClick={close}>Close</Button>}
    >
      {!rule.allowed ? (
        <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
          <p className="text-sm font-bold text-ink">This quotation cannot be revised</p>
          <p className="mt-1 text-xs text-muted">{rule.reason}</p>
        </div>
      ) : step === 'form' ? (
        <form onSubmit={handleSubmit(() => setStep('review'))} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-line bg-canvas/60 px-3 py-2 text-[11px] text-muted">
            <ShieldCheck className="h-4 w-4 text-accent-dark" /> The current version stays archived; saving creates v{currentVersion(offer) + 1} without deleting history.
          </div>
          <Input label="Price per unit" type="number" {...register('pricePerUnit')} error={errors.pricePerUnit?.message} />
          <Input label="Final quoted price per unit" type="number" {...register('finalPrice')} error={errors.finalPrice?.message} />
          <Input label="Discount" type="number" {...register('discount')} error={errors.discount?.message} />
          <Input label="On-road price (optional)" type="number" {...register('onRoadPrice')} error={errors.onRoadPrice?.message} />
          <Input label="Delivery charges (optional)" type="number" {...register('deliveryCharges')} error={errors.deliveryCharges?.message} />
          <Input label="Delivery time (days)" type="number" {...register('deliveryDays')} error={errors.deliveryDays?.message} />
          <Select label="Vehicle availability" {...register('availability')} error={errors.availability?.message}>
            {AVAILABILITY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Input label="Validity (days)" type="number" {...register('validityDays')} error={errors.validityDays?.message} />
          <Input label="Estimated delivery timeframe" {...register('estimatedDeliveryTimeframe')} error={errors.estimatedDeliveryTimeframe?.message} />
          <Input label="Warranty" {...register('warranty')} error={errors.warranty?.message} />
          <Input label="Free services" {...register('freeServices')} error={errors.freeServices?.message} />
          <div className="sm:col-span-2"><Textarea label="Additional dealer notes" rows={2} {...register('message')} error={errors.message?.message} /></div>
          <div className="sm:col-span-2"><Textarea label="Terms & conditions" rows={2} {...register('termsAndConditions')} error={errors.termsAndConditions?.message} /></div>
          <div className="sm:col-span-2"><Textarea label="Reason for this revision" rows={2} {...register('changeReason')} error={errors.changeReason?.message} placeholder="Describe what changed and why" /></div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
            <p className="text-xs font-bold text-accent-dark">Changes to be saved</p>
            <p className="mt-1 text-[11px] text-muted">Version {currentVersion(offer)} remains unchanged in history. The new version will be v{currentVersion(offer) + 1}.</p>
          </div>
          {changes.length ? (
            <div className="overflow-hidden rounded-xl border border-line">
              <div className="grid grid-cols-[1fr_1fr_1fr] gap-2 border-b border-line bg-canvas/70 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-muted">
                <span>Field</span><span>Current</span><span>New</span>
              </div>
              {changes.map((c) => (
                <div key={c.field} className="grid grid-cols-[1fr_1fr_1fr] gap-2 border-b border-line px-3 py-2 text-[11px] last:border-0">
                  <span className="font-semibold text-ink">{c.label}</span>
                  <span className="text-muted line-through">{c.from}</span>
                  <span className="font-semibold text-ink">{c.to}</span>
                </div>
              ))}
            </div>
          ) : <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">No field values changed. Only the revision note will be recorded.</p>}
          <div className="rounded-xl bg-canvas/70 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Reason for revision</p>
            <p className="mt-1 text-xs text-ink-soft">{values.changeReason}</p>
          </div>
        </div>
      )}
    </Modal>
  )
}
