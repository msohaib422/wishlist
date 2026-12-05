import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Truck, CheckCircle2, AlertTriangle, Edit3, ExternalLink, Calendar, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { Card, CardHeader, CardBody } from '../ui/Card'
import { Badge } from '../ui/Badge'
import Button from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Input, Textarea } from '../ui/Input'
import { cn, formatDate, formatDateTime, getErrorMessage } from '../../lib/utils'

const DELIVERY_TONE = {
  not_started: 'neutral',
  awaiting_collection: 'info',
  dealer_marked_delivered: 'warning',
  buyer_confirmation_pending: 'warning',
  disputed: 'danger',
  completed: 'success',
}

const DELIVERY_LABEL = {
  not_started: 'Not started',
  awaiting_collection: 'Awaiting collection',
  dealer_marked_delivered: 'Dealer marked delivered',
  buyer_confirmation_pending: 'Buyer confirmation pending',
  disputed: 'Delivery disputed',
  completed: 'Handover completed',
}

export default function HandoverSection({ purchase, role = 'buyer', onChanged }) {
  const queryClient = useQueryClient()
  const purchaseId = purchase?._id
  const delivery = purchase?.delivery || {}
  const deliveryStatus = delivery.status || 'not_started'
  const vd = purchase?.vehicleDetails || {}
  const actualColor = vd.color || purchase?.vehicle?.colors?.[0] || ''
  const chassisNumber = vd.chassisNumber || ''
  const engineNumber = vd.engineNumber || ''
  const col = purchase?.collectionInfo || {}
  const disputes = purchase?.disputes || []

  const [editOpen, setEditOpen] = useState(false)
  const [deliverOpen, setDeliverOpen] = useState(false)
  const [disputeOpen, setDisputeOpen] = useState(false)

  const [form, setForm] = useState({
    color: vd.color || '',
    chassisNumber: vd.chassisNumber || '',
    engineNumber: vd.engineNumber || '',
    expectedDate: col.expectedDate ? new Date(col.expectedDate).toISOString().slice(0, 10) : '',
    contactPerson: col.contactPerson || '',
    instructions: col.instructions || '',
  })

  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10))
  const [deliveryTime, setDeliveryTime] = useState(new Date().toTimeString().slice(0, 5))
  const [handoverNotes, setHandoverNotes] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)

  const [disputeStatement, setDisputeStatement] = useState('')
  const [disputeFile, setDisputeFile] = useState(null)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['purchase', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['dealer-purchase', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['admin-purchase-detail', purchaseId] })
    queryClient.invalidateQueries({ queryKey: ['purchases'] })
    queryClient.invalidateQueries({ queryKey: ['admin-purchases'] })
    onChanged?.()
  }

  const updateDetails = useMutation({
    mutationFn: () => api.patch(`/purchases/${purchaseId}/handover-details`, form),
    onSuccess: () => {
      toast.success('Vehicle & collection details saved')
      setEditOpen(false)
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const markDelivered = useMutation({
    mutationFn: () => {
      const fd = new FormData()
      fd.append('actualDeliveryDate', deliveryDate)
      fd.append('actualDeliveryTime', deliveryTime)
      if (handoverNotes) fd.append('handoverNotes', handoverNotes)
      if (receiptFile) fd.append('file', receiptFile)
      return api.post(`/purchases/${purchaseId}/delivery/dealer-confirm`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: () => {
      toast.success('Marked as delivered — buyer notified to confirm receipt')
      setDeliverOpen(false)
      setHandoverNotes('')
      setReceiptFile(null)
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const confirmReceived = useMutation({
    mutationFn: () => api.post(`/purchases/${purchaseId}/delivery/buyer-confirm`, {}),
    onSuccess: () => {
      toast.success('Vehicle receipt confirmed! Purchase completed.')
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const reportNotReceived = useMutation({
    mutationFn: () => {
      const fd = new FormData()
      fd.append('statement', disputeStatement)
      if (disputeFile) fd.append('file', disputeFile)
      return api.post(`/purchases/${purchaseId}/delivery/buyer-dispute`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: () => {
      toast.success('Dispute submitted and escalated to Admin')
      setDisputeOpen(false)
      setDisputeStatement('')
      setDisputeFile(null)
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const canEditDetails = (role === 'dealer' || role === 'admin') && purchase?.status !== 'cancelled'
  const canDealerDeliver =
    role === 'dealer' &&
    purchase?.status !== 'cancelled' &&
    ['not_started', 'awaiting_collection'].includes(deliveryStatus) &&
    (!purchase?.advanceInvoice || purchase.advanceInvoice.paymentStatus === 'verified')
  const canBuyerConfirm = role === 'buyer' && deliveryStatus === 'buyer_confirmation_pending'

  return (
    <>
      <Card>
        <CardHeader
          title="Physical Vehicle Handover & Delivery"
          subtitle="Mutual confirmation between dealership and buyer"
          action={<Badge tone={DELIVERY_TONE[deliveryStatus] || 'neutral'}>{DELIVERY_LABEL[deliveryStatus] || deliveryStatus}</Badge>}
        />
        <CardBody className="space-y-4 text-xs">
          {/* Vehicle Identification & Collection Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Color</p>
              <p className="mt-1 font-semibold text-ink">{actualColor || 'Not recorded for this deal'}</p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Chassis Number</p>
              <p className={cn('mt-1 font-semibold text-ink', chassisNumber ? 'font-mono' : 'text-[11px] text-muted')}>
                {chassisNumber || 'Dealer must provide the chassis number when the physical vehicle is allocated.'}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Engine Number</p>
              <p className={cn('mt-1 font-semibold text-ink', engineNumber ? 'font-mono' : 'text-[11px] text-muted')}>
                {engineNumber || 'Dealer must provide the engine number when the specific vehicle is allocated.'}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Expected Collection</p>
              <p className="mt-1 font-semibold text-ink">
                {col.expectedDate ? formatDate(col.expectedDate) : 'TBD'}
              </p>
            </div>
          </div>

          {(col.instructions || col.contactPerson) && (
            <div className="rounded-xl border border-line p-3 text-xs text-muted">
              {col.contactPerson && <p>Dealer Contact: <strong className="text-ink">{col.contactPerson}</strong></p>}
              {col.instructions && <p className="mt-1">Collection Instructions: {col.instructions}</p>}
            </div>
          )}

          {/* Buyer Mutual Confirmation Banner */}
          {canBuyerConfirm && (
            <div className="rounded-xl border-2 border-accent/50 bg-accent/5 p-4">
              <div className="flex items-start gap-3">
                <Truck className="mt-0.5 h-5 w-5 shrink-0 text-accent-dark" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-ink">Has the dealer physically handed over your vehicle?</p>
                  <p className="mt-1 text-xs text-muted">
                    The dealer marked this vehicle as delivered on{' '}
                    <strong>{delivery.actualDeliveryDate || formatDate(delivery.dealerConfirmedAt)}</strong>
                    {delivery.actualDeliveryTime ? ` at ${delivery.actualDeliveryTime}` : ''}.
                    Please inspect the vehicle before confirming.
                  </p>
                  {delivery.handoverNotes && (
                    <p className="mt-2 rounded-lg bg-surface p-2 text-xs text-ink">Dealer note: {delivery.handoverNotes}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="accent" loading={confirmReceived.isPending} onClick={() => confirmReceived.mutate()}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Received
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setDisputeOpen(true)}>
                      <AlertTriangle className="h-3.5 w-3.5" /> Not Received
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Delivery Record Summary */}
          {delivery.dealerConfirmedAt && (
            <div className="rounded-xl border border-line bg-canvas/40 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Handover Record</p>
              <p className="mt-1 text-ink">
                Dealer marked delivered: <strong>{delivery.actualDeliveryDate} {delivery.actualDeliveryTime}</strong> ({formatDateTime(delivery.dealerConfirmedAt)})
              </p>
              {delivery.buyerConfirmedAt && (
                <p className="mt-1 text-success font-semibold">
                  Buyer confirmed physical receipt on {formatDateTime(delivery.buyerConfirmedAt)}
                </p>
              )}
              {delivery.handoverReceipt?.url && (
                <a href={delivery.handoverReceipt.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-accent-dark hover:underline">
                  View signed handover receipt <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Dispute Alert */}
          {disputes.length > 0 && (
            <div className="rounded-xl border border-danger/30 bg-danger/5 p-3">
              <div className="flex items-center gap-2 font-bold text-danger">
                <ShieldAlert className="h-4 w-4" /> Delivery Dispute ({disputes[0].disputeReferenceId}) · {disputes[0].status.replace(/_/g, ' ')}
              </div>
              <p className="mt-1 text-xs text-ink">Buyer statement: {disputes[0].buyerStatement}</p>
              {disputes[0].resolution?.reason && (
                <p className="mt-1 text-xs text-muted">Admin resolution ({disputes[0].resolution.decision?.replace(/_/g, ' ')}): {disputes[0].resolution.reason}</p>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap justify-end gap-2">
            {canEditDetails && (
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                <Edit3 className="h-3.5 w-3.5" /> Edit Vehicle &amp; Collection Info
              </Button>
            )}
            {canDealerDeliver && (
              <Button size="sm" variant="accent" onClick={() => setDeliverOpen(true)}>
                <Truck className="h-3.5 w-3.5" /> Mark as Delivered
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Edit Handover Details Modal */}
      <Modal open={editOpen} onOpenChange={setEditOpen} title="Vehicle & Collection Details" size="md" dismissible>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
            <Input label="Chassis Number" value={form.chassisNumber} onChange={(e) => setForm({ ...form, chassisNumber: e.target.value })} />
            <Input label="Engine Number" value={form.engineNumber} onChange={(e) => setForm({ ...form, engineNumber: e.target.value })} />
            <Input label="Expected Collection Date" type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} />
          </div>
          <Input label="Dealer Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
          <Textarea label="Collection Instructions" rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" loading={updateDetails.isPending} onClick={() => updateDetails.mutate()}>Save Details</Button>
          </div>
        </div>
      </Modal>

      {/* Dealer Mark as Delivered Modal */}
      <Modal open={deliverOpen} onOpenChange={setDeliverOpen} title="Mark Vehicle as Delivered" description="The purchase will remain pending until the buyer confirms physical receipt." size="md" dismissible>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Actual Delivery Date" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
            <Input label="Actual Delivery Time" type="time" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value)} />
          </div>
          <Textarea label="Handover Notes" rows={3} value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} placeholder="e.g. Keys, manual, and original invoice handed over to buyer." />
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Signed Handover Receipt (optional)</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setDeliverOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" loading={markDelivered.isPending} onClick={() => markDelivered.mutate()}>Confirm Handover</Button>
          </div>
        </div>
      </Modal>

      {/* Buyer Non-Delivery Dispute Modal */}
      <Modal open={disputeOpen} onOpenChange={setDisputeOpen} title="Report Vehicle Not Received" description="This will pause completion and escalate the case to Wishlist Admin for review." size="md" dismissible>
        <div className="space-y-3">
          <Textarea label="Explain what happened" rows={4} value={disputeStatement} onChange={(e) => setDisputeStatement(e.target.value)} placeholder="Describe why the vehicle has not been physically received..." />
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Supporting Evidence (optional)</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setDisputeFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setDisputeOpen(false)}>Cancel</Button>
            <Button variant="danger" size="sm" disabled={disputeStatement.trim().length < 5} loading={reportNotReceived.isPending} onClick={() => reportNotReceived.mutate()}>
              Submit Dispute
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
