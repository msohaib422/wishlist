import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, Car, Users, Truck } from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Select, Textarea } from '../../../components/ui/Input'
import Button from '../../../components/ui/Button'
import { LoadingState, ErrorState } from '../../../components/ui/States'
import { formatDate } from '../../../lib/utils'
import { Money, Field, Block } from './shared'

export default function InitiatePurchaseModal({ open, onOpenChange, onDone }) {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-purchase-eligible'],
    queryFn: () => api.get('/admin/purchases/eligible'),
    enabled: open,
  })
  const rows = data?.data?.items || []
  const groups = useMemo(() => {
    const seen = new Map()
    for (const r of rows) if (!seen.has(r.group)) seen.set(r.group, r)
    return [...seen.values()]
  }, [rows])
  const [groupId, setGroupId] = useState('')
  const [buyerId, setBuyerId] = useState('')
  const [note, setNote] = useState('')

  const selectedGroup = groups.find((g) => String(g.group) === String(groupId))
  const members = rows.filter((r) => String(r.group) === String(groupId) && !r.alreadyPurchased)

  const create = useMutation({
    mutationFn: () => api.post('/admin/purchases/initiate', { groupId, offerId: selectedGroup.offer, buyerId, note }),
    onSuccess: () => {
      toast.success('Purchase initiated and sent to the dealer for confirmation')
      onOpenChange(false)
      setGroupId(''); setBuyerId(''); setNote('')
      queryClient.invalidateQueries({ queryKey: ['admin-purchases'] })
      queryClient.invalidateQueries({ queryKey: ['admin-purchase-overview'] })
      onDone?.()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not initiate purchase'),
  })

  const ready = selectedGroup && buyerId

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Initiate purchase" description="Only groups with an eligible selected quotation can initiate a purchase." size="lg" dismissible className="purchases-light-modal"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button loading={create.isPending} disabled={!ready} onClick={() => create.mutate()}>Confirm & initiate</Button></>}>
      {isLoading ? <LoadingState label="Loading eligible groups…" /> : isError ? <ErrorState message="Could not load eligible groups." onRetry={refetch} /> : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-canvas/50 px-4 py-8 text-center text-sm text-muted">No groups currently have an eligible selected quotation within the purchase window.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Buying group" value={groupId} onChange={(e) => { setGroupId(e.target.value); setBuyerId('') }}>
              <option value="">Select a group…</option>
              {groups.map((g) => <option key={g.group} value={g.group}>{g.groupTitle}</option>)}
            </Select>
            <Select label="Eligible member" value={buyerId} onChange={(e) => setBuyerId(e.target.value)} disabled={!selectedGroup}>
              <option value="">Select a buyer…</option>
              {members.map((m) => <option key={m.buyer} value={m.buyer}>{m.buyerName || m.buyerEmail || m.buyer}{m.buyerEmail ? ` · ${m.buyerEmail}` : ''}</option>)}
            </Select>
          </div>

          {selectedGroup && (
            <>
              <Block title="Selected quotation" note={`v${selectedGroup.offerRevision || 1}`}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
                  <Field label="Group"><span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-muted" />{selectedGroup.groupTitle}</span></Field>
                  <Field label="Final quoted price"><Money value={selectedGroup.finalPrice} currency={selectedGroup.currency} /></Field>
                  <Field label="Currency">{selectedGroup.currency}</Field>
                  <Field label="Dealer"><span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-muted" />{selectedGroup.dealer?.businessName || 'Dealer'}</span></Field>
                  <Field label="Dealer verification">{selectedGroup.dealer?.verificationStatus || '—'}</Field>
                  <Field label="Vehicle"><span className="flex items-center gap-1.5"><Car className="h-3.5 w-3.5 text-muted" />{[selectedGroup.vehicle?.manufacturer?.name || selectedGroup.vehicle?.manufacturer, selectedGroup.vehicle?.model, selectedGroup.vehicle?.variant].filter(Boolean).join(' ')}</span></Field>
                  <Field label="Delivery"><span className="flex items-center gap-1.5"><Truck className="h-3.5 w-3.5 text-muted" />{selectedGroup.estimatedDeliveryTimeframe || `${selectedGroup.deliveryDays ?? '—'} days`}</span></Field>
                  <Field label="Availability">{selectedGroup.availability || '—'}</Field>
                  <Field label="Purchase deadline">{formatDate(selectedGroup.purchaseDeadline)}</Field>
                </div>
              </Block>
              <Textarea label="Note to dealer (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Any context for the dealer" />
              <p className="border-t border-line pt-3 text-[11px] text-muted">The purchase is created in <span className="font-semibold text-ink">pending dealer confirmation</span>. No price or status is invented; the agreed amount is snapshotted from this exact quotation version.</p>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
