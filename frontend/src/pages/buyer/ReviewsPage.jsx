import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Star, MessageSquare, Flag } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Tabs } from '../../components/ui/Misc'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatDate } from '../../lib/utils'

const schema = z.object({
  targetType: z.enum(['dealer', 'vehicle']),
  dealer: z.string().optional(),
  vehicle: z.string().optional(),
  rating: z.coerce.number().min(1).max(5),
  title: z.string().optional(),
  comment: z.string().min(5, 'At least 5 characters'),
})

const reportSchema = z.object({
  targetType: z.enum(['dealer', 'vehicle', 'group', 'offer', 'purchase', 'user']),
  targetId: z.string().min(1),
  reason: z.enum(['fraud', 'misleading_information', 'harassment', 'quality_issue', 'payment_issue', 'other']),
  description: z.string().min(10, 'Please add a little more detail'),
})

export default function ReviewsPage() {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState('mine')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const { data: mine, isLoading, isError, refetch } = useQuery({ queryKey: ['reviews', 'mine'], queryFn: () => api.get('/reviews/mine') })
  const { data: reports } = useQuery({ queryKey: ['reports', 'mine'], queryFn: () => api.get('/reviews/reports/mine') })
  const { data: dealers } = useQuery({ queryKey: ['dealers', 'public'], queryFn: () => api.get('/dealers') })
  const { data: vehicles } = useQuery({ queryKey: ['vehicles', 'all'], queryFn: () => api.get('/catalog/vehicles?limit=100') })

  const reviewForm = useForm({ resolver: zodResolver(schema), defaultValues: { targetType: 'dealer', rating: 5 } })
  const targetType = reviewForm.watch('targetType')
  const reportForm = useForm({ resolver: zodResolver(reportSchema), defaultValues: { targetType: 'dealer', reason: 'other' } })

  const submitReview = useMutation({
    mutationFn: (values) => api.post('/reviews', values),
    onSuccess: () => { toast.success('Review submitted for moderation'); setReviewOpen(false); reviewForm.reset({ targetType: 'dealer', rating: 5 }); queryClient.invalidateQueries({ queryKey: ['reviews'] }) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not submit review'),
  })
  const submitReport = useMutation({
    mutationFn: (values) => api.post('/reviews/reports', values),
    onSuccess: () => { toast.success('Report submitted'); setReportOpen(false); reportForm.reset(); queryClient.invalidateQueries({ queryKey: ['reports'] }) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not submit report'),
  })

  return (
    <div>
      <PageHeader eyebrow="Community" title="Reviews & reports" description="Share your experience after a verified purchase and help keep the marketplace trustworthy."
        actions={<><Button variant="outline" onClick={() => setReportOpen(true)}><Flag className="h-4 w-4" /> Report an issue</Button><Button variant="accent" onClick={() => setReviewOpen(true)}><Star className="h-4 w-4" /> Write a review</Button></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'mine', label: 'My reviews' }, { value: 'reports', label: 'My reports' }]} className="mb-5 max-w-xs" />

      {tab === 'mine' ? (
        isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : mine?.data?.items?.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {mine.data.items.map((r) => (
              <Card key={r._id}>
                <CardBody>
                  <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="text-sm text-accent">{'★'.repeat(r.rating)}<span className="text-line">{'★'.repeat(5 - r.rating)}</span></span>{r.verifiedPurchase && <Badge tone="success">Verified purchase</Badge>}</div><StatusBadge status={r.status} /></div>
                  <p className="mt-3 text-sm font-bold text-ink">{r.title || `${r.targetType} review`}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{r.comment}</p>
                  <p className="mt-3 text-[11px] text-muted">Submitted {formatDate(r.createdAt)}</p>
                </CardBody>
              </Card>
            ))}
          </div>
        ) : <EmptyState icon={MessageSquare} title="No reviews yet" description="After a verified purchase, share your experience with the community." action={<Button onClick={() => setReviewOpen(true)}>Write a review</Button>} />
      ) : reports?.data?.items?.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {reports.data.items.map((r) => (
            <Card key={r._id}><CardBody>
              <div className="flex items-center justify-between"><p className="text-sm font-bold capitalize text-ink">{r.reason.replace(/_/g, ' ')}</p><StatusBadge status={r.status} /></div>
              <p className="mt-2 text-xs text-muted">{r.description}</p>
              <p className="mt-3 text-[11px] text-muted">Submitted {formatDate(r.createdAt)}</p>
            </CardBody></Card>
          ))}
        </div>
      ) : <EmptyState icon={Flag} title="No reports submitted" description="Use the report button to flag anything suspicious." />}

      <Modal open={reviewOpen} onOpenChange={setReviewOpen} title="Write a review" description="Reviews are published after admin moderation." size="lg"
        footer={<><Button variant="ghost" onClick={() => setReviewOpen(false)}>Cancel</Button><Button loading={submitReview.isPending} onClick={reviewForm.handleSubmit((v) => submitReview.mutate({
          targetType: v.targetType,
          ...(v.targetType === 'dealer' ? { dealer: v.dealer } : { vehicle: v.vehicle }),
          rating: Number(v.rating),
          title: v.title,
          comment: v.comment,
        }))}>Submit review</Button></>}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <Select label="Review type" {...reviewForm.register('targetType')}>
            <option value="dealer">Dealer</option><option value="vehicle">Vehicle</option>
          </Select>
          {targetType === 'dealer' ? (
            <Select label="Dealer" {...reviewForm.register('dealer')}>
              <option value="">Select dealer…</option>
              {(dealers?.data?.items || []).map((d) => <option key={d._id} value={d._id}>{d.businessName}</option>)}
            </Select>
          ) : (
            <Select label="Vehicle" {...reviewForm.register('vehicle')}>
              <option value="">Select vehicle…</option>
              {(vehicles?.data || []).map((v) => <option key={v._id} value={v._id}>{v.manufacturer?.name} {v.model}</option>)}
            </Select>
          )}
          <Select label="Rating" {...reviewForm.register('rating')}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
          </Select>
          <Input label="Title (optional)" {...reviewForm.register('title')} placeholder="Enter title" />
          <div className="sm:col-span-2"><Textarea label="Your review" rows={4} {...reviewForm.register('comment')} error={reviewForm.formState.errors.comment?.message} placeholder="Write your review" /></div>
        </form>
      </Modal>

      <Modal open={reportOpen} onOpenChange={setReportOpen} title="Report an issue" description="Our admin team reviews every report." size="lg"
        footer={<><Button variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button><Button loading={submitReport.isPending} onClick={reportForm.handleSubmit((v) => submitReport.mutate(v))}>Submit report</Button></>}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <Select label="What are you reporting?" {...reportForm.register('targetType')}>
            {['dealer', 'vehicle', 'group', 'offer', 'purchase', 'user'].map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Input label="Item ID" placeholder="Paste the ID from the URL" {...reportForm.register('targetId')} error={reportForm.formState.errors.targetId?.message} />
          <Select label="Reason" {...reportForm.register('reason')} className="sm:col-span-2">
            {['fraud', 'misleading_information', 'harassment', 'quality_issue', 'payment_issue', 'other'].map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
          </Select>
          <div className="sm:col-span-2"><Textarea label="Details" rows={4} {...reportForm.register('description')} error={reportForm.formState.errors.description?.message} placeholder="Enter details" /></div>
        </form>
      </Modal>
    </div>
  )
}
