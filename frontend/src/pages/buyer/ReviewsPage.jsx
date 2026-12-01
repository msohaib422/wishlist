import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flag, MessageSquare, ShieldCheck, Star } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Tabs } from '../../components/ui/Misc'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Card, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatDate } from '../../lib/utils'

const reviewSchema = z.object({
  purchaseId: z.string().min(1, 'Choose a verified purchase'),
  targetType: z.enum(['vehicle', 'dealer']),
  rating: z.coerce.number().min(1).max(5),
  title: z.string().max(140).optional(),
  comment: z.string().trim().min(5, 'At least 5 characters').max(2000),
})

const reportSchema = z.object({
  targetType: z.enum(['dealer', 'vehicle', 'purchase']),
  targetId: z.string().min(1, 'Choose the item you want to report'),
  reason: z.enum(['fraud', 'misleading_information', 'harassment', 'quality_issue', 'payment_issue', 'other']),
  description: z.string().trim().min(10, 'Please add a little more detail').max(3000),
})

const REPORT_REASONS = {
  fraud: 'Suspected fraud or scam',
  misleading_information: 'Misleading information',
  harassment: 'Harassment or inappropriate conduct',
  quality_issue: 'Vehicle or service quality issue',
  payment_issue: 'Payment or pricing issue',
  other: 'Something else',
}

function vehicleLabel(vehicle) {
  return [vehicle?.manufacturer?.name, vehicle?.model, vehicle?.variant].filter(Boolean).join(' · ') || 'Vehicle'
}

function purchaseLabel(purchase) {
  return `${vehicleLabel(purchase?.vehicle)} · ${purchase?.dealer?.businessName || 'Dealer'}`
}

export default function ReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedVehicle = searchParams.get('vehicle') || ''
  const linkedPurchase = searchParams.get('purchase') || ''
  const reportVehicle = searchParams.get('reportVehicle') || ''
  const reportPurchase = searchParams.get('reportPurchase') || ''
  const queryClient = useQueryClient()
  const [tab, setTab] = useState('mine')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const { data: mine, isLoading, isError, refetch } = useQuery({ queryKey: ['reviews', 'mine'], queryFn: () => api.get('/reviews/mine') })
  const { data: reports } = useQuery({ queryKey: ['reports', 'mine'], queryFn: () => api.get('/reviews/reports/mine') })
  const { data: purchases } = useQuery({ queryKey: ['purchases', 'mine'], queryFn: () => api.get('/purchases/mine') })
  const { data: dealers } = useQuery({ queryKey: ['dealers', 'public'], queryFn: () => api.get('/dealers') })
  const { data: vehicles } = useQuery({ queryKey: ['vehicles', 'all'], queryFn: () => api.get('/catalog/vehicles?limit=100') })

  const allPurchases = purchases?.data?.items || []
  const verifiedPurchases = useMemo(() => allPurchases.filter((purchase) => purchase.status === 'verified'), [allPurchases])
  const dealerItems = dealers?.data?.items || []
  const vehicleItems = vehicles?.data || []
  const reviewForm = useForm({ resolver: zodResolver(reviewSchema), defaultValues: { purchaseId: '', targetType: 'vehicle', rating: 5, title: '', comment: '' } })
  const reportForm = useForm({ resolver: zodResolver(reportSchema), defaultValues: { targetType: 'purchase', targetId: '', reason: 'other', description: '' } })
  const reportTargetField = reportForm.register('targetType')
  const reviewPurchaseId = reviewForm.watch('purchaseId')
  const reportTargetType = reportForm.watch('targetType')
  const selectedReviewPurchase = verifiedPurchases.find((purchase) => purchase._id === reviewPurchaseId)
  const selectedReportedVehicle = vehicleItems.find((vehicle) => vehicle._id === reportVehicle)
  const selectedReportedPurchase = allPurchases.find((purchase) => purchase._id === reportPurchase)

  useEffect(() => {
    const matchingPurchase = verifiedPurchases.find((purchase) => purchase._id === linkedPurchase || purchase.vehicle?._id === linkedVehicle)
    if (linkedVehicle || linkedPurchase) {
      setReviewOpen(true)
      if (matchingPurchase) {
        reviewForm.setValue('purchaseId', matchingPurchase._id)
        reviewForm.setValue('targetType', 'vehicle')
      }
    }
  }, [linkedVehicle, linkedPurchase, verifiedPurchases, reviewForm])

  useEffect(() => {
    if (reportVehicle) {
      reportForm.reset({ targetType: 'vehicle', targetId: reportVehicle, reason: 'other', description: '' })
      setTab('reports')
      setReportOpen(true)
    } else if (reportPurchase) {
      reportForm.reset({ targetType: 'purchase', targetId: reportPurchase, reason: 'other', description: '' })
      setTab('reports')
      setReportOpen(true)
    }
  }, [reportVehicle, reportPurchase, reportForm])

  const clearLinkedTarget = () => setSearchParams({})
  const closeReview = () => { setReviewOpen(false); if (linkedVehicle || linkedPurchase) clearLinkedTarget() }
  const closeReport = () => { setReportOpen(false); if (reportVehicle || reportPurchase) clearLinkedTarget() }
  const openReview = () => {
    reviewForm.reset({ purchaseId: '', targetType: 'vehicle', rating: 5, title: '', comment: '' })
    setReviewOpen(true)
  }
  const openReport = () => {
    reportForm.reset({ targetType: 'purchase', targetId: '', reason: 'other', description: '' })
    setReportOpen(true)
  }

  const submitReview = useMutation({
    mutationFn: (values) => api.post('/reviews', values),
    onSuccess: () => {
      toast.success('Review submitted for moderation')
      closeReview()
      reviewForm.reset({ purchaseId: '', targetType: 'vehicle', rating: 5, title: '', comment: '' })
      queryClient.invalidateQueries({ queryKey: ['reviews'] })
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not submit review'),
  })
  const submitReport = useMutation({
    mutationFn: (values) => api.post('/reviews/reports', values),
    onSuccess: () => {
      toast.success('Report submitted. We will keep you updated.')
      closeReport()
      reportForm.reset({ targetType: 'purchase', targetId: '', reason: 'other', description: '' })
      queryClient.invalidateQueries({ queryKey: ['reports'] })
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not submit report'),
  })

  const submitReviewForm = reviewForm.handleSubmit((values) => {
    const purchase = verifiedPurchases.find((item) => item._id === values.purchaseId)
    if (!purchase?.vehicle?._id || !purchase?.dealer?._id) {
      toast.error('Choose one of your verified purchases')
      return
    }
    submitReview.mutate({
      targetType: values.targetType,
      dealer: purchase.dealer._id,
      vehicle: purchase.vehicle._id,
      group: purchase.group?._id,
      rating: Number(values.rating),
      title: values.title,
      comment: values.comment,
    })
  })

  const reportOptions = reportTargetType === 'purchase' ? allPurchases : reportTargetType === 'vehicle' ? vehicleItems : dealerItems
  const reportOptionLabel = (item) => {
    if (reportTargetType === 'purchase') return purchaseLabel(item)
    if (reportTargetType === 'vehicle') return vehicleLabel(item)
    return item.businessName || 'Dealer'
  }
  const reportTargetLabel = (report) => {
    if (report.targetType === 'purchase') return purchaseLabel(allPurchases.find((item) => item._id === String(report.targetId)))
    if (report.targetType === 'vehicle') return vehicleLabel(vehicleItems.find((item) => item._id === String(report.targetId)))
    if (report.targetType === 'dealer') return dealerItems.find((item) => item._id === String(report.targetId))?.businessName || 'Dealer'
    return `Reported ${report.targetType}`
  }

  return (
    <div>
      <PageHeader eyebrow="Community" title="Reviews & reports" description="Review a verified purchase or flag an issue for our trust and safety team."
        actions={<><Button variant="outline" onClick={openReport}><Flag className="h-4 w-4" /> Report an issue</Button><Button variant="accent" onClick={openReview}><Star className="h-4 w-4" /> Write a review</Button></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'mine', label: 'My reviews' }, { value: 'reports', label: 'My reports' }]} className="mb-5 max-w-xs" />

      {tab === 'mine' ? (
        isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : mine?.data?.items?.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {mine.data.items.map((review) => (
              <Card key={review._id}>
                <CardBody>
                  <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="text-sm text-accent">{'★'.repeat(review.rating)}<span className="text-line">{'★'.repeat(5 - review.rating)}</span></span>{review.verifiedPurchase && <Badge tone="success">Verified purchase</Badge>}</div><StatusBadge status={review.status} /></div>
                  <p className="mt-3 text-sm font-bold text-ink">{review.title || `${review.targetType} review`}</p>
                  {(review.vehicle || review.dealer) && <p className="mt-1 text-[11px] font-semibold text-accent-dark">{review.vehicle ? `${review.vehicle.model}${review.vehicle.variant ? ` · ${review.vehicle.variant}` : ''}` : review.dealer?.businessName}</p>}
                  <p className="mt-1 text-xs leading-relaxed text-muted">{review.comment}</p>
                  {review.status === 'rejected' && review.rejectionReason && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[11px] text-danger"><span className="font-semibold">Moderation note:</span> {review.rejectionReason}</p>}
                  <p className="mt-3 text-[11px] text-muted">Submitted {formatDate(review.createdAt)}</p>
                </CardBody>
              </Card>
            ))}
          </div>
        ) : <EmptyState icon={MessageSquare} title="No reviews yet" description="After your purchase is verified, share a useful, honest review." action={<Button onClick={openReview}>Write a review</Button>} />
      ) : reports?.data?.items?.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {reports.data.items.map((report) => (
            <Card key={report._id}><CardBody>
              <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-bold text-ink">{REPORT_REASONS[report.reason] || report.reason}</p><p className="mt-0.5 text-[11px] font-semibold text-accent-dark">{reportTargetLabel(report)}</p></div><StatusBadge status={report.status} /></div>
              <p className="mt-2 text-xs leading-relaxed text-muted">{report.description}</p>
              {report.resolution && <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-[11px] text-ink-soft"><span className="font-semibold">Team update:</span> {report.resolution}</p>}
              <p className="mt-3 text-[11px] text-muted">Submitted {formatDate(report.createdAt)}</p>
            </CardBody></Card>
          ))}
        </div>
      ) : <EmptyState icon={Flag} title="No reports submitted" description="If something feels wrong, tell us and we will review it." action={<Button variant="outline" onClick={openReport}>Report an issue</Button>} />}

      <Modal open={reviewOpen} onOpenChange={(open) => open ? setReviewOpen(true) : closeReview()} title="Write a review" description="Reviews are linked to verified purchases and published after moderation." size="lg"
        footer={<><Button variant="ghost" onClick={closeReview}>Cancel</Button><Button loading={submitReview.isPending} disabled={!verifiedPurchases.length} onClick={submitReviewForm}>Submit review</Button></>}>
        {!verifiedPurchases.length ? (
          <div className="rounded-xl border border-line bg-canvas p-5 text-center"><ShieldCheck className="mx-auto h-6 w-6 text-muted" /><p className="mt-2 text-sm font-bold text-ink">No verified purchase yet</p><p className="mt-1 text-xs leading-relaxed text-muted">A review becomes available after an administrator verifies your purchase.</p></div>
        ) : (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
            <Select label="Verified purchase" className="sm:col-span-2" error={reviewForm.formState.errors.purchaseId?.message} {...reviewForm.register('purchaseId')}>
              <option value="">Choose a purchase…</option>
              {verifiedPurchases.map((purchase) => <option key={purchase._id} value={purchase._id}>{purchaseLabel(purchase)}</option>)}
            </Select>
            {selectedReviewPurchase && <div className="sm:col-span-2 rounded-xl bg-canvas px-3 py-2 text-xs text-muted">Your review will be marked as a verified purchase for {purchaseLabel(selectedReviewPurchase)}.</div>}
            <Select label="What are you reviewing?" {...reviewForm.register('targetType')}><option value="vehicle">The vehicle</option><option value="dealer">The dealer</option></Select>
            <Select label="Rating" {...reviewForm.register('rating')}>
              {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} star{rating > 1 ? 's' : ''}</option>)}
            </Select>
            <Input label="Title (optional)" className="sm:col-span-2" {...reviewForm.register('title')} placeholder="Summarise your experience" />
            <div className="sm:col-span-2"><Textarea label="Your review" rows={5} {...reviewForm.register('comment')} error={reviewForm.formState.errors.comment?.message} placeholder="Describe what went well and what future buyers should know." /></div>
          </form>
        )}
      </Modal>

      <Modal open={reportOpen} onOpenChange={(open) => open ? setReportOpen(true) : closeReport()} title="Report an issue" description="Share the facts you have. Our team reviews every report and will update you here." size="lg"
        footer={<><Button variant="ghost" onClick={closeReport}>Cancel</Button><Button loading={submitReport.isPending} onClick={reportForm.handleSubmit((values) => submitReport.mutate(values))}>Submit report</Button></>}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
          {reportVehicle ? (
            <Input label="Vehicle" value={selectedReportedVehicle ? vehicleLabel(selectedReportedVehicle) : 'Selected marketplace vehicle'} readOnly />
          ) : reportPurchase ? (
            <Input label="Purchase" value={selectedReportedPurchase ? purchaseLabel(selectedReportedPurchase) : 'Selected purchase'} readOnly />
          ) : <>
            <Select label="What are you reporting?" {...reportTargetField} onChange={(event) => { reportTargetField.onChange(event); reportForm.setValue('targetId', '') }}>
              <option value="purchase">A purchase or transaction</option><option value="vehicle">A vehicle listing</option><option value="dealer">A dealer</option>
            </Select>
            <Select label="Choose the item" error={reportForm.formState.errors.targetId?.message} {...reportForm.register('targetId')}>
              <option value="">Choose an item…</option>
              {reportOptions.map((item) => <option key={item._id} value={item._id}>{reportOptionLabel(item)}</option>)}
            </Select>
          </>}
          <Select label="What happened?" className="sm:col-span-2" {...reportForm.register('reason')}>
            {Object.entries(REPORT_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <div className="sm:col-span-2"><Textarea label="Describe the issue" rows={5} {...reportForm.register('description')} error={reportForm.formState.errors.description?.message} placeholder="Include dates, amounts, messages, or other details that can help us investigate." /></div>
        </form>
      </Modal>
    </div>
  )
}
