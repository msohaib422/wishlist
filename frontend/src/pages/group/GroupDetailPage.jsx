import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { UsersRound, MapPin, Clock, ArrowLeft, Send, LogOut, ShieldAlert, Gavel, ShoppingCart, Check, Megaphone, CircleDollarSign, Truck } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, Tabs, Progress } from '../../components/ui/Misc'
import { StatusBadge, Badge } from '../../components/ui/Badge'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Input, Textarea } from '../../components/ui/Input'
import { formatINR, formatDate, timeLeft, initials, cn } from '../../lib/utils'

export default function GroupDetailPage({ initialTab = 'overview' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const [tab, setTab] = useState(initialTab)
  const [message, setMessage] = useState('')
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [confirmDeal, setConfirmDeal] = useState(null)
  const [confirmOpenVoting, setConfirmOpenVoting] = useState(false)
  const [confirmCloseVoting, setConfirmCloseVoting] = useState(false)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['group', id, user?._id],
    queryFn: () => api.get(`/groups/${id}`),
    refetchInterval: (query) => ['forming', 'locked', 'voting', 'deal_selected'].includes(query.state.data?.data?.group?.status) ? 5000 : false,
  })
  const { data: voteProgress } = useQuery({
    queryKey: ['votes', id, 'progress'],
    queryFn: () => api.get(`/votes/${id}/progress`),
    enabled: data?.data?.group?.status === 'voting',
    refetchInterval: 3000,
  })

  useEffect(() => setTab(initialTab), [initialTab, id])

  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['group', id] }); queryClient.invalidateQueries({ queryKey: ['votes', id] }) }
  const group = data?.data?.group
  const members = data?.data?.members || []
  const messages = data?.data?.messages || []
  const offers = data?.data?.offers || []
  const selectedOffer = data?.data?.selectedOffer

  const action = (fn, success) => fn.mutate()
  const join = useMutation({ mutationFn: () => api.post(`/groups/${id}/join`), onSuccess: () => { toast.success('Joined the group'); refresh() }, onError: (e) => toast.error(e.response?.data?.message || 'Could not join') })
  const leave = useMutation({ mutationFn: () => api.post(`/groups/${id}/leave`), onSuccess: () => { toast.success('You left the group'); setConfirmLeave(false); refresh() }, onError: (e) => toast.error(e.response?.data?.message || 'Could not leave') })
  const cancel = useMutation({ mutationFn: () => api.post(`/groups/${id}/cancel`), onSuccess: () => { toast.success('Group cancelled'); setConfirmCancel(false); refresh() }, onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel') })
  const post = useMutation({
    mutationFn: (payload) => api.post(`/groups/${id}/messages`, payload),
    onSuccess: () => { setMessage(''); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not post message'),
  })
  const vote = useMutation({
    mutationFn: (offer) => api.post(`/votes/${id}`, { offer }),
    onSuccess: () => { toast.success('Vote recorded'); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not vote'),
  })
  const purchase = useMutation({
    mutationFn: (offer) => api.post(`/purchases/groups/${id}`, { offer }),
    onSuccess: (res) => { toast.success('Purchase initiated'); navigate(`/purchases/${res.data.purchase._id}`) },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not initiate purchase'),
  })
  const selectDeal = useMutation({
    mutationFn: (offer) => api.post(`/groups/${id}/select-deal`, { offer }),
    onSuccess: () => { toast.success('Deal selected'); setConfirmDeal(null); queryClient.invalidateQueries({ queryKey: ['offers', 'deals'], refetchType: 'all' }); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not select deal'),
  })
  const openVotingMutation = useMutation({
    mutationFn: () => api.post(`/groups/${id}/open-voting`),
    onSuccess: () => { toast.success('Voting opened'); setConfirmOpenVoting(false); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not open voting'),
  })
  const closeVotingMutation = useMutation({
    mutationFn: () => api.post(`/groups/${id}/close-voting`),
    onSuccess: () => { toast.success('Voting closed'); setConfirmCloseVoting(false); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not close voting'),
  })

  if (isLoading) return <LoadingState />
  if (isError || !group) return <ErrorState onRetry={refetch} />

  const isMember = group.isMember
  const isCreator = String(group.createdBy?._id) === String(user?._id)
  const canJoin = group.status === 'forming' && !isMember && user?.role === 'buyer'
  const availableOffers = offers.filter((o) => ['active', 'selected'].includes(o.status))
  const myVote = voteProgress?.data?.myVote

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Back</button>
      <PageHeader eyebrow={group.vehicle?.manufacturer?.name || 'Buying group'} title={group.title}
        description={group.description || 'Group buy coordinated on Wishlist.'}
        actions={<div className="flex flex-wrap gap-2">
          {canJoin && <Button variant="accent" onClick={() => action(join)} loading={join.isPending}>Join group</Button>}
          {isMember && !isCreator && group.status === 'forming' && <Button variant="outline" onClick={() => setConfirmLeave(true)}><LogOut className="h-4 w-4" /> Leave</Button>}
          {isCreator && ['forming', 'locked'].includes(group.status) && <Button variant="outline" className="text-danger" onClick={() => setConfirmCancel(true)}><ShieldAlert className="h-4 w-4" /> Cancel group</Button>}
          {isCreator && group.status === 'locked' && (group.offerCount || offers.length) > 0 && <Button variant="accent" onClick={() => setConfirmOpenVoting(true)} loading={openVotingMutation.isPending}>Open Voting</Button>}
          {isCreator && group.status === 'voting' && !group.votingClosedAt && <Button variant="outline" onClick={() => setConfirmCloseVoting(true)} loading={closeVotingMutation.isPending}>Close Voting</Button>}
        </div>} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardBody>
              <div className="flex flex-wrap items-center gap-2"><StatusBadge status={group.status} /><Badge tone="ink">{group.memberCount}/{group.targetSize} members</Badge>{group.city && <Badge tone="muted"><MapPin className="mr-1 h-3 w-3" />{group.city}</Badge>}</div>
              <Progress className="mt-5" value={group.progressPercent || 0} label="Group progress" />
              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-canvas p-3"><p className="text-[11px] text-muted">Joining deadline</p><p className="mt-1 text-xs font-bold text-ink">{formatDate(group.joinDeadline)}</p><p className="text-[11px] text-accent-dark">{timeLeft(group.joinDeadline)}</p></div>
                <div className="rounded-xl bg-canvas p-3"><p className="text-[11px] text-muted">Offers received</p><p className="mt-1 text-xs font-bold text-ink">{group.offerCount || offers.length}</p><p className="text-[11px] text-muted">From verified dealers</p></div>
                <div className="rounded-xl bg-canvas p-3"><p className="text-[11px] text-muted">Created</p><p className="mt-1 text-xs font-bold text-ink">{formatDate(group.createdAt)}</p><p className="text-[11px] text-muted">by {group.createdBy?.name}</p></div>
              </div>
            </CardBody>
          </Card>

          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'overview', label: 'Overview' },
            { value: 'offers', label: `Offers (${availableOffers.length})` },
            { value: 'vote', label: 'Voting' },
            { value: 'purchase', label: 'Purchase' },
            { value: 'activity', label: `Activity (${messages.length})` },
          ]} />

          {tab === 'overview' && (
            <Card><CardHeader title="Group members" subtitle="Buyers in this group" />
              <div className="divide-y divide-line">
                {members.map((m) => (
                  <div key={m._id} className="flex items-center gap-3 px-5 py-3.5">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-[11px] font-bold text-white">{initials(m.user?.name)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-ink">{m.user?.name}{String(m.user?._id) === String(user?._id) ? ' (you)' : ''}</p><p className="text-[11px] text-muted">{m.user?.city || '—'}</p></div>
                    {m.role === 'creator' && <Badge tone="accent">Creator</Badge>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === 'offers' && (
            <Card>
              <CardHeader title="Dealer quotations" subtitle="Every offer is versioned and shown side by side" />
              <CardBody>
                {availableOffers.length ? (
                  <div className="space-y-4">
                    {availableOffers.map((o) => (
                      <div key={o._id} className={cn('rounded-2xl border p-5', String(selectedOffer?._id) === String(o._id) ? 'border-success bg-success/5' : 'border-line')}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2"><p className="text-sm font-bold text-ink">{o.dealer?.businessName || 'Dealer'}</p>{String(selectedOffer?._id) === String(o._id) && <Badge tone="success">Selected</Badge>}</div>
                            <p className="mt-0.5 text-[11px] text-muted">{o.dealer?.address?.city}, {o.dealer?.address?.state} · ★ {o.dealer?.rating?.average || 'New'}</p>
                          </div>
                          <div className="text-right"><p className="text-xl font-extrabold text-ink">{formatINR(o.finalPrice, true)}</p><p className="text-[11px] text-muted">per unit</p></div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
                          {[
                            ['On-road', o.onRoadPrice ? formatINR(o.onRoadPrice, true) : '—'],
                            ['Delivery', `${o.deliveryDays} days`],
                            ['Warranty', o.warranty || '—'],
                            ['Revision', `v${(o.revisionCount || 0) + 1}`],
                          ].map(([l, v]) => <div key={l}><p className="text-[10px] uppercase tracking-wide text-muted">{l}</p><p className="text-xs font-semibold text-ink">{v}</p></div>)}
                        </div>
                        {o.extras?.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{o.extras.map((e) => <span key={e} className="rounded-md bg-canvas px-2 py-1 text-[10px] text-muted">{e}</span>)}</div>}
                        {o.message && <p className="mt-3 text-xs italic text-muted">“{o.message}”</p>}
                        {group.status === 'voting' && isMember && (
                          <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                            <span className="text-xs text-muted">{myVote === o._id ? 'You voted for this offer' : 'Cast your vote for this offer'}</span>
                            <Button size="sm" variant={myVote === o._id ? 'soft' : 'accent'} disabled={Boolean(myVote)} loading={vote.isPending} onClick={() => vote.mutate(o._id)}>
                              {myVote === o._id ? <><Check className="h-4 w-4" /> Voted</> : <><Gavel className="h-4 w-4" /> Vote</>}
                            </Button>
                          </div>
                        )}
                        {isCreator && !selectedOffer && ['locked', 'voting'].includes(group.status) && (
                          <Button className="mt-4 w-full" variant="accent" onClick={() => setConfirmDeal(o._id)}>
                            Choose This Deal
                          </Button>
                        )}
                        {group.status === 'deal_selected' && isMember && String(selectedOffer?._id) === String(o._id) && (
                          <Button className="mt-4 w-full" variant="accent" onClick={() => purchase.mutate(o._id)} loading={purchase.isPending}><ShoppingCart className="h-4 w-4" /> Initiate my purchase</Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="No quotations yet" description="Dealers can quote once the group is locked. Check back soon." />}
              </CardBody>
            </Card>
          )}

          {tab === 'vote' && (
            <Card>
              <CardHeader title="Voting" subtitle="One vote per member, per round. A strict majority wins." />
              <CardBody>
                {group.status === 'voting' && voteProgress?.data ? (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-xl bg-canvas p-3 text-center"><p className="text-lg font-extrabold text-ink">{voteProgress.data.votesCast}</p><p className="text-[10px] text-muted">Votes cast</p></div>
                      <div className="rounded-xl bg-canvas p-3 text-center"><p className="text-lg font-extrabold text-ink">{voteProgress.data.eligible}</p><p className="text-[10px] text-muted">Eligible members</p></div>
                      <div className="rounded-xl bg-canvas p-3 text-center"><p className="text-lg font-extrabold text-ink">{voteProgress.data.quorum}</p><p className="text-[10px] text-muted">Quorum needed</p></div>
                    </div>
                    <div className="mt-4 flex items-center justify-between rounded-xl border border-line px-4 py-3"><span className="text-xs font-semibold text-ink">Round {voteProgress.data.round}</span><span className="text-xs text-accent-dark">{timeLeft(voteProgress.data.voteDeadline)}</span></div>
                    <div className="mt-5 space-y-3">
                      {(voteProgress.data.results || []).map((r) => {
                        const offer = offers.find((o) => String(o._id) === String(r.offer))
                        return (
                          <div key={r.offer} className="rounded-xl border border-line p-4">
                            <div className="flex justify-between text-xs"><span className="font-bold text-ink">{offer?.dealer?.businessName || 'Dealer'} · {formatINR(offer?.finalPrice, true)}</span><span className="font-bold text-ink">{r.count} {r.count === 1 ? 'vote' : 'votes'}</span></div>
                            <Progress className="mt-2" tone={myVote === r.offer ? 'accent' : 'info'} value={(r.count / (voteProgress.data.eligible || 1)) * 100} />
                          </div>
                        )
                      })}
                    </div>
                    <p className="mt-5 text-xs text-muted">Review the offers in the <button className="font-semibold text-accent-dark hover:underline" onClick={() => setTab('offers')}>Offers</button> tab to cast or change your ballot.</p>
                  </>
                ) : (
                  <EmptyState icon={Gavel} title={group.status === 'voting' ? 'Loading voting data…' : 'Voting is not open'} description={group.status === 'voting' ? '' : 'Voting opens automatically after the quotation window closes with at least one offer.'} />
                )}
              </CardBody>
            </Card>
          )}

          {tab === 'purchase' && (
            <Card>
              <CardHeader title="Purchase" subtitle="Your individual purchase of the selected offer" />
              <CardBody>
                {group.status === 'deal_selected' && selectedOffer ? (
                  <div className="rounded-2xl border border-success/30 bg-success/5 p-5">
                    <div className="flex items-center gap-2"><Check className="h-5 w-5 text-success" /><p className="text-sm font-bold text-ink">A deal was selected</p></div>
                    <p className="mt-2 text-xs text-muted">{selectedOffer.dealer?.businessName} · {formatINR(selectedOffer.finalPrice, true)} per unit. Complete your purchase before {formatDate(group.purchaseDeadline)}.</p>
                    {isMember && <Button variant="accent" className="mt-4" onClick={() => purchase.mutate(selectedOffer._id)} loading={purchase.isPending}><ShoppingCart className="h-4 w-4" /> Initiate my purchase</Button>}
                    {!isMember && <p className="mt-4 text-xs text-muted">Only group members can purchase this offer.</p>}
                  </div>
                ) : group.status === 'completed' ? (
                  <EmptyState icon={Check} title="Group completed" description="All purchases in this group have been verified." />
                ) : (
                  <EmptyState icon={ShoppingCart} title="Purchases open after a deal is selected" description="Each buyer purchases individually; the group completes only when every purchase is verified." />
                )}
              </CardBody>
            </Card>
          )}

          {tab === 'activity' && (
            <Card>
              <CardHeader title="Group activity" subtitle="Messages and announcements" />
              {isMember && (
                <div className="border-b border-line p-4">
                  <div className="flex gap-2">
                    <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write a message to the group…" onKeyDown={(e) => { if (e.key === 'Enter' && message.trim()) post.mutate({ text: message }) }} />
                    <Button onClick={() => message.trim() && post.mutate({ text: message })} loading={post.isPending} aria-label="Send"><Send className="h-4 w-4" /></Button>
                  </div>
                  {isCreator && <button onClick={() => message.trim() && post.mutate({ text: message, type: 'announcement' })} className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-dark hover:underline"><Megaphone className="h-3.5 w-3.5" /> Post as announcement</button>}
                </div>
              )}
              <div className="max-h-[420px] space-y-4 overflow-y-auto p-5 scrollbar-thin">
                {messages.map((m) => (
                  <div key={m._id} className={cn('rounded-xl p-3', m.type === 'system' ? 'bg-canvas text-muted' : m.type === 'announcement' ? 'border border-accent/30 bg-accent/5' : 'border border-line')}>
                    <div className="flex items-center justify-between gap-2"><p className="text-[11px] font-bold text-ink">{m.authorName || m.author?.name || 'System'}</p><span className="text-[10px] text-muted">{formatDate(m.createdAt)}</span></div>
                    <p className="mt-1 text-xs text-ink-soft">{m.text}</p>
                  </div>
                ))}
                {!messages.length && <p className="py-8 text-center text-xs text-muted">No activity yet.</p>}
              </div>
            </Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card>
            <CardBody>
              <p className="text-xs font-bold text-ink">Vehicle in this group</p>
              {group.vehicle && (
                <button onClick={() => navigate(`/vehicles/${group.vehicle._id}`)} className="mt-3 block w-full text-left">
                  <img src={group.vehicle.images?.[0]?.url} alt="" className="h-36 w-full rounded-xl object-cover" />
                  <p className="mt-3 text-sm font-bold text-ink">{group.vehicle.manufacturer?.name} {group.vehicle.model}</p>
                  <p className="text-xs text-muted">{group.vehicle.variant} · {group.vehicle.year}</p>
                  <p className="mt-2 text-base font-extrabold text-accent-dark">{formatINR(group.vehicle.exShowroomPrice, true)}</p>
                  <p className="text-[11px] font-semibold text-accent-dark">View full details →</p>
                </button>
              )}
            </CardBody>
          </Card>
          {selectedOffer && (
            <Card>
              <CardHeader title="Selected deal" />
              <CardBody>
                <p className="text-sm font-bold text-ink">{selectedOffer.dealer?.businessName}</p>
                <p className="mt-1 text-xl font-extrabold text-accent-dark">{formatINR(selectedOffer.finalPrice, true)}</p>
                <div className="mt-3 space-y-1.5 text-[11px] text-muted">
                  <p className="flex items-center gap-1.5"><Truck className="h-3.5 w-3.5" /> Delivery in {selectedOffer.deliveryDays} days</p>
                  <p className="flex items-center gap-1.5"><CircleDollarSign className="h-3.5 w-3.5" /> Selected {formatDate(group.selectedAt)}</p>
                </div>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardBody>
              <p className="text-xs font-bold text-ink">Need help?</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">Group rules are enforced on the server: deadlines, capacity, one-vote-per-member and verified purchases. Admins monitor all activity.</p>
            </CardBody>
          </Card>
        </aside>
      </div>

      <ConfirmDialog open={confirmLeave} onOpenChange={setConfirmLeave} title="Leave this group?" description="You can only leave while the group is forming. This cannot be undone." confirmLabel="Leave group" destructive loading={leave.isPending} onConfirm={() => leave.mutate()} />
      <ConfirmDialog open={confirmCancel} onOpenChange={setConfirmCancel} title="Cancel this group?" description="All members will be notified and the group will be closed permanently." confirmLabel="Cancel group" destructive loading={cancel.isPending} onConfirm={() => cancel.mutate()} />
      <ConfirmDialog open={confirmOpenVoting} onOpenChange={setConfirmOpenVoting} title="Open voting?" description="Eligible members will be able to vote on received quotations." confirmLabel="Open voting" loading={openVotingMutation.isPending} onConfirm={() => openVotingMutation.mutate()} />
      <ConfirmDialog open={confirmCloseVoting} onOpenChange={setConfirmCloseVoting} title="Close voting?" description="No further votes will be accepted after closing." confirmLabel="Close voting" loading={closeVotingMutation.isPending} onConfirm={() => closeVotingMutation.mutate()} />
      <ConfirmDialog open={Boolean(confirmDeal)} onOpenChange={(v) => !v && setConfirmDeal(null)} title="Select this deal?" description="This will finalize the chosen quotation for the group." confirmLabel="Select deal" loading={selectDeal.isPending} onConfirm={() => selectDeal.mutate(confirmDeal)} />
    </div>
  )
}
