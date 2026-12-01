import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { UsersRound, Heart, ShoppingCart, Bell, ArrowRight, Plus, Search, AlertCircle } from 'lucide-react'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, SectionTitle } from '../../components/ui/Misc'
import { StatCard, Card, CardHeader } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, LoadingState } from '../../components/ui/States'
import { Progress } from '../../components/ui/Misc'
import { formatINR, timeLeft, formatDateTime } from '../../lib/utils'
import Button from '../../components/ui/Button'

export default function BuyerDashboard() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const updateUser = useAuthStore((s) => s.updateUser)
  const { data: groups, isLoading: gLoading } = useQuery({ queryKey: ['groups', 'mine', user?._id], queryFn: () => api.get('/groups/mine'), staleTime: 0, refetchOnMount: 'always' })
  const { data: purchases } = useQuery({ queryKey: ['purchases', 'mine'], queryFn: () => api.get('/purchases/mine') })
  const { data: wishlist } = useQuery({ queryKey: ['wishlist'], queryFn: () => api.get('/wishlist') })
  const { data: me } = useQuery({ queryKey: ['auth', 'me'], queryFn: () => api.get('/auth/me'), staleTime: 30000 })
  useEffect(() => { if (me?.data?.user) updateUser(me.data.user) }, [me, updateUser])
  const { data: notes } = useQuery({ queryKey: ['notifications', 'recent'], queryFn: () => api.get('/notifications?limit=4') })

  const myGroups = groups?.data?.items || []
  const active = myGroups.filter((g) => ['forming', 'locked', 'voting', 'deal_selected'].includes(g.status))
  const myPurchases = purchases?.data?.items || []

  return (
    <div>
      <PageHeader eyebrow="Buyer portal" title={`Good to see you, ${user?.name?.split(' ')[0]}`}
        description="Track your groups, offers and purchases from one place."
        actions={<><Button variant="outline" onClick={() => navigate('/marketplace')}><Search className="h-4 w-4" /> Browse cars</Button><Button variant="accent" onClick={() => navigate('/app/groups')}><Plus className="h-4 w-4" /> New group</Button></>} />

      {user?.verificationStatus === 'rejected' && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-5">
          <AlertCircle className="h-5 w-5 text-danger" />
          <div className="flex-1">
            <p className="text-sm font-bold text-ink">Your verification was rejected</p>
            <p className="text-xs text-muted">{user?.rejectionReason ? `Reason: ${user.rejectionReason}` : 'Please review your profile and contact support if needed.'}</p>
          </div>
          <Button size="sm" onClick={() => navigate('/app/profile')}>Update profile</Button>
        </div>
      )}
      {(user?.verificationStatus || 'unverified') !== 'verified' && user?.verificationStatus !== 'rejected' && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-5">
          <AlertCircle className="h-5 w-5 text-warning" />
          <div className="flex-1"><p className="text-sm font-bold text-ink">Your account verification is pending</p><p className="text-xs text-muted">Complete your profile and await admin verification before accessing all features.</p></div>
          <Button size="sm" onClick={() => navigate('/app/profile')}>Complete profile</Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active groups" value={active.length} icon={UsersRound} tone="info" sub="Forming to deal selected" />
        <StatCard label="Saved cars" value={wishlist?.data?.count || 0} icon={Heart} tone="danger" sub="In your wishlist" />
        <StatCard label="Purchases" value={myPurchases.length} icon={ShoppingCart} tone="accent" sub={`${myPurchases.filter((p) => p.status === 'verified').length} verified`} />
        <StatCard label="Unread alerts" value={notes?.meta?.unreadCount || 0} icon={Bell} tone="warning" sub="Since your last visit" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Your groups" subtitle="Progress of groups you're part of" action={<button onClick={() => navigate('/app/groups')} className="text-xs font-semibold text-accent-dark hover:underline">View all →</button>} />
          <div className="divide-y divide-line">
            {gLoading ? <LoadingState /> : active.length ? active.slice(0, 5).map((g) => (
              <button key={g._id} onClick={() => navigate(`/groups/${g._id}`)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-canvas/60">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-bold text-ink">{g.title}</p><StatusBadge status={g.status} /></div>
                  <p className="mt-1 text-[11px] text-muted">{g.vehicle?.manufacturer?.name} {g.vehicle?.model} · {g.memberCount}/{g.targetSize} members</p>
                  <Progress className="mt-2 max-w-xs" value={g.progressPercent || 0} />
                </div>
                <span className="hidden shrink-0 text-right text-[11px] text-muted sm:block">{timeLeft(g.joinDeadline || g.voteDeadline)}</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
              </button>
            )) : <div className="p-5"><EmptyState title="No active groups" description="Join a compatible group or create one to start saving." action={<Button size="sm" onClick={() => navigate('/app/groups')}>Explore groups</Button>} /></div>}
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Recent activity" action={<button onClick={() => navigate('/notifications')} className="text-xs font-semibold text-accent-dark hover:underline">All</button>} />
            <div className="divide-y divide-line">
              {(notes?.data?.items || []).slice(0, 4).map((n) => (
                <div key={n._id} className="px-5 py-3.5">
                  <p className="text-xs font-bold text-ink">{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{n.message}</p>
                  <p className="mt-1 text-[10px] text-muted/70">{formatDateTime(n.createdAt)}</p>
                </div>
              ))}
              {!notes?.data?.items?.length && <p className="px-5 py-8 text-center text-xs text-muted">No recent activity.</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Quick actions" />
            <div className="grid grid-cols-2 gap-2 p-4">
              {[
                { label: 'Browse cars', to: '/marketplace', icon: Search },
                { label: 'Find groups', to: '/app/groups', icon: UsersRound },
                { label: 'My wishlist', to: '/app/wishlist', icon: Heart },
                { label: 'Purchases', to: '/app/purchases', icon: ShoppingCart },
              ].map(({ label, to, icon: Icon }) => (
                <button key={label} onClick={() => navigate(to)} className="flex flex-col items-start gap-2 rounded-xl border border-line p-3 text-left transition hover:border-accent hover:bg-canvas">
                  <Icon className="h-4 w-4 text-accent-dark" /><span className="text-xs font-semibold text-ink">{label}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
