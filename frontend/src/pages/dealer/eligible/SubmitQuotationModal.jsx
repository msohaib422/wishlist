import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BadgeCheck, Check, CircleAlert, FileCheck2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../../lib/api'
import Button from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Input, Select, Textarea } from '../../../components/ui/Input'
import { getErrorMessage, getFieldErrors, formatPKR } from '../../../lib/utils'

const AVAILABILITY = [
  ['in_stock', 'In stock — ready to deliver'],
  ['limited_stock', 'Limited stock'],
  ['factory_order', 'Factory order'],
  ['booking_required', 'Booking required'],
  ['awaiting_manufacturer_confirmation', 'Awaiting manufacturer confirmation'],
]

const schema = z.object({
  pricePerUnit: z.coerce.number().min(1, 'Enter a valid price per unit'),
  finalPrice: z.coerce.number().min(1, 'Enter the final price per unit'),
  discount: z.coerce.number().min(0).default(0),
  onRoadPrice: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().min(0).optional()),
  deliveryCharges: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().min(0).optional()),
  deliveryDays: z.coerce.number().int().min(0).max(365),
  validityDays: z.coerce.number().int().min(1).max(90),
  availability: z.enum(['in_stock', 'limited_stock', 'factory_order', 'booking_required', 'awaiting_manufacturer_confirmation']),
  estimatedDeliveryTimeframe: z.string().max(200).optional(),
  warranty: z.string().max(200).optional(),
  freeServices: z.string().max(200).optional(),
  message: z.string().max(1000).optional(),
  termsAndConditions: z.string().max(4000).optional(),
}).refine((v) => v.finalPrice <= v.pricePerUnit, {
  path: ['finalPrice'],
  message: 'Final price cannot exceed price per unit',
})

function SummaryRow({ label, value, strong, muted }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? 'border-t border-line pt-3 text-ink' : ''}`}>
      <span className={`text-xs ${muted ? 'text-muted' : 'text-ink-soft'}`}>{label}</span>
      <span className={`${strong ? 'text-sm font-extrabold' : 'text-xs font-semibold'} text-ink`}>{value}</span>
    </div>
  )
}

function VerificationBlock() {
  return (
    <div className="rounded-2xl border border-warning/30 bg-warning/5 p-5">
      <CircleAlert className="h-6 w-6 text-warning" />
      <p className="mt-3 text-sm font-bold text-ink">Verification required before quoting</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Only verified dealerships can submit quotations. Your application must be approved by an administrator first.
      </p>
      <Link to="/dealer/verification" className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-soft">
        <BadgeCheck className="h-4 w-4" /> Go to Verification
      </Link>
    </div>
  )
}

/**
 * Quotation workflow: details → review → confirmation.
 * Uses the existing POST /offers/groups/:groupId endpoint (DealerOffer + immutable revision).
 */
export default function SubmitQuotationModal({ opportunity, open, onClose, verified = true, onSubmitted }) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState('form')
  const [submittedOffer, setSubmittedOffer] = useState(null)
  const quantity = Number(opportunity?.targetSize || 1)
  const {
    register, handleSubmit, setError, watch, getValues, reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      pricePerUnit: opportunity?.vehicle?.exShowroomPrice || '',
      finalPrice: opportunity?.vehicle?.exShowroomPrice || '',
      discount: 0,
      deliveryDays: 15,
      validityDays: 7,
      availability: 'in_stock',
    },
  })

  const submit = useMutation({
    mutationFn: (values) => api.post(`/offers/groups/${opportunity._id}`, values),
    onSuccess: (res) => {
      const offer = res?.data?.offer
      setSubmittedOffer(offer)
      setStep('success')
      toast.success('Quotation submitted successfully')
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      onSubmitted?.(offer)
    },
    onError: (e) => {
      const details = getFieldErrors(e)
      if (Array.isArray(details)) {
        details.forEach(({ field, messages }) => {
          if (field && messages?.length) setError(field, { message: messages[0] })
        })
      }
      const message = getErrorMessage(e)
      if (/already submitted/i.test(message)) {
        queryClient.invalidateQueries({ queryKey: ['offers', 'eligible'] })
        setStep('duplicate')
        return
      }
      toast.error(message || 'Could not submit quotation')
    },
  })

  const values = watch()
  const breakdown = useMemo(() => {
    const unit = Number(values.finalPrice) || 0
    const list = Number(values.pricePerUnit) || 0
    const discount = Number(values.discount) || 0
    const delivery = Number(values.deliveryCharges) || 0
    return {
      listTotal: list * quantity,
      quotedTotal: unit * quantity,
      savings: Math.max(0, (list - unit) * quantity),
      discount,
      delivery,
      payable: unit * quantity + delivery,
    }
  }, [values.finalPrice, values.pricePerUnit, values.discount, values.deliveryCharges, quantity])

  const close = () => {
    onClose?.()
    setTimeout(() => { setStep('form'); setSubmittedOffer(null); reset() }, 200)
  }

  const footer = (() => {
    if (step === 'form') {
      return (
        <>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          {verified && (
            <Button variant="accent" onClick={handleSubmit(() => setStep('review'))} loading={isSubmitting}>
              Review quotation <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </>
      )
    }
    if (step === 'review') {
      return (
        <>
          <Button variant="ghost" onClick={() => setStep('form')}><ArrowLeft className="h-4 w-4" /> Back</Button>
          <Button variant="accent" loading={submit.isPending} onClick={handleSubmit((v) => submit.mutate(v))}>
            <FileCheck2 className="h-4 w-4" /> Confirm &amp; submit
          </Button>
        </>
      )
    }
    return <Button variant="primary" onClick={close}>Done</Button>
  })()

  const title = step === 'success' ? 'Quotation submitted' : step === 'duplicate' ? 'Quotation already on file' : 'Submit a quotation'

  return (
    <Modal
      open={Boolean(open && opportunity)}
      onOpenChange={(v) => !v && close()}
      title={title}
      description={step === 'form' ? `${opportunity?.reference} · ${opportunity?.vehicle?.manufacturer} ${opportunity?.vehicle?.model}` : undefined}
      size="lg"
      footer={footer}
    >
      {!verified ? <VerificationBlock /> : step === 'success' ? (
        <div className="py-4 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-success/10 text-success"><Check className="h-7 w-7" /></span>
          <p className="mt-4 text-sm font-bold text-ink">Your quotation is now live for this group.</p>
          <p className="mt-2 text-xs text-muted">It has been saved as the first immutable revision and is visible in My Quotations.</p>
          <div className="mx-auto mt-5 max-w-sm rounded-xl border border-line bg-canvas/60 p-4 text-left">
            <SummaryRow label="Quotation reference" value={`EG-${String(submittedOffer?._id || '').slice(-8).toUpperCase()}`} />
            <SummaryRow label="Final price per unit" value={formatPKR(submittedOffer?.finalPrice)} />
            <SummaryRow label="Validity" value={`${submittedOffer?.validityDays || 7} days`} />
            <SummaryRow label="Status" value="Active · v1" />
          </div>
          <Link to="/dealer/offers" onClick={close} className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-accent-dark hover:underline">
            Open My Quotations <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : step === 'duplicate' ? (
        <div className="py-4">
          <CircleAlert className="h-7 w-7 text-warning" />
          <p className="mt-3 text-sm font-bold text-ink">You have already quoted this group.</p>
          <p className="mt-2 text-xs text-muted">One quotation per dealer per group is allowed. Open My Quotations to revise your existing quotation while the window is open.</p>
          <Link to="/dealer/offers" onClick={close} className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-soft">
            Go to My Quotations <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div>
          {step === 'review' && (
            <div className="mb-5 rounded-2xl border border-accent/30 bg-accent/5 p-4">
              <p className="text-xs font-bold text-accent-dark">Final confirmation</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Review the financial breakdown below. Submitting creates quotation version 1 immediately; later changes are revisions, not new quotations.
              </p>
            </div>
          )}

          {step === 'form' ? (
            <form onSubmit={handleSubmit(() => setStep('review'))} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-canvas/60 px-3 py-2 text-[11px] text-muted">
                <ShieldCheck className="h-4 w-4 text-accent-dark" />
                Currency is set by the platform: <span className="font-bold text-ink">PKR</span>. No conversion is applied.
              </div>
              <Input label="Price per unit (Rs.)" type="number" {...register('pricePerUnit')} error={errors.pricePerUnit?.message} />
              <Input label="Final quoted price per unit (Rs.)" type="number" {...register('finalPrice')} error={errors.finalPrice?.message} hint="Must not exceed price per unit" />
              <Input label="Discount per unit (Rs.)" type="number" {...register('discount')} error={errors.discount?.message} />
              <Input label="On-road price (Rs., optional)" type="number" {...register('onRoadPrice')} error={errors.onRoadPrice?.message} />
              <Input label="Delivery charges (Rs., optional)" type="number" {...register('deliveryCharges')} error={errors.deliveryCharges?.message} />
              <Input label="Delivery time (days)" type="number" {...register('deliveryDays')} error={errors.deliveryDays?.message} />
              <Select label="Vehicle availability" {...register('availability')} error={errors.availability?.message}>
                {AVAILABILITY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
              <Input label="Quotation validity (days)" type="number" {...register('validityDays')} error={errors.validityDays?.message} />
              <Input label="Estimated delivery timeframe" {...register('estimatedDeliveryTimeframe')} error={errors.estimatedDeliveryTimeframe?.message} placeholder="e.g. within 3 weeks of order" />
              <Input label="Warranty" {...register('warranty')} error={errors.warranty?.message} placeholder="e.g. 3 years / 100,000 km" />
              <Input label="Free services" {...register('freeServices')} error={errors.freeServices?.message} placeholder="e.g. 2 free services" />
              <div className="sm:col-span-2">
                <Textarea label="Message to the group" rows={2} {...register('message')} error={errors.message?.message} placeholder="Introduce your offer to the buyers" />
              </div>
              <div className="sm:col-span-2">
                <Textarea label="Terms & conditions" rows={2} {...register('termsAndConditions')} error={errors.termsAndConditions?.message} placeholder="Any conditions that apply to this quotation" />
              </div>
              <p className="text-[11px] text-muted sm:col-span-2">
                Every submission creates an immutable revision. You can revise until the quotation window closes.
              </p>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl border border-line bg-surface p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Financial breakdown · PKR</p>
                <div className="mt-3">
                  <SummaryRow label={`Price per unit × ${quantity} units`} value={formatPKR(breakdown.listTotal)} />
                  <SummaryRow label="Discount applied" value={`− ${formatPKR(breakdown.savings)}`} />
                  <SummaryRow label="Quoted group total" value={formatPKR(breakdown.quotedTotal)} />
                  <SummaryRow label="Delivery charges" value={formatPKR(breakdown.delivery)} muted={!breakdown.delivery} />
                  <SummaryRow label="Estimated total payable by group" value={formatPKR(breakdown.payable)} strong />
                </div>
                <p className="mt-3 text-[11px] text-muted">Illustrative total based on the required quantity. Buyers pay per unit; final amounts are confirmed in the purchase workflow.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ['Delivery time', `${getValues('deliveryDays')} days`],
                  ['Validity', `${getValues('validityDays')} days`],
                  ['Availability', AVAILABILITY.find(([v]) => v === getValues('availability'))?.[1] || '—'],
                  ['Warranty', getValues('warranty') || 'Not specified'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-line bg-canvas/50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
                    <p className="mt-1 text-xs font-semibold text-ink">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
