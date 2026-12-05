import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Handshake, ArrowRight, CircleDollarSign, Search, RefreshCw, Download,
  AlertCircle, CheckCircle2, Clock, UsersRound, Truck, MapPin, CarFront,
  GitCompareArrows, ShoppingCart,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, Pagination, Tabs, Progress } from '../../components/ui/Misc'
import { StatCard } from '../../components/ui/Card'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { formatINR, formatDate, timeLeft, titleCase, cn } from '../../lib/utils'
import DealDetailModal from './deals/DealDetailModal'

function escapeCsv(val) {
  const s = String(val ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function exportDealsCsv(items) {
  const headers = [
    'Group Title', 'Vehicle', 'City', 'State', 'Group Status',
    'Winning Price', 'Delivery Days', 'Active Buyers', 'Initiated Orders',
    'Pending Confirmation', 'Verified Orders', 'Contract Value', 'Verified Revenue',
    'Selected On', 'Purchase Deadline',
  ]
  const rows = items.map((g) => {
    const vehicle = [g.vehicle?.manufacturer?.name, g.vehicle?.model, g.vehicle?.variant].filter(Boolean).join(' ')
    const ps = g.purchaseStats || {}
    return [
      g.title,
      vehicle,
      g.city || '',
      g.state || '',
      titleCase(g.status),
      g.selectedOffer?.finalPrice ?? '',
      g.selectedOffer?.deliveryDays ?? '',
      g.memberCount ?? 0,
      ps.active ?? 0,
      ps.pendingConfirmation ?? 0,
      ps.verified ?? 0,
      ps.potentialValue ?? 0,
      ps.verifiedValue ?? 0,
      g.selectedAt ? new Date(g.selectedAt).toISOString().slice(0, 10) : '',
      g.purchaseDeadline ? new Date(g.purchaseDeadline).toISOString().slice(0, 10) : '',
    ].map(escapeCsv).join(',')
  })
  const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `selected-deals-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function DealerDealsPage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const [searchParams, setSearchParams] = useSearchParams()
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)

  const selectedDealId = searchParams.get('deal') || null
  const openDeal = (id) => {
    const next = new URLSearchParams(searchParams)
    next.set('deal', id)
    setSearchParams(next, { replace: true })
  }
  const closeDeal = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('deal')
    setSearchParams(next, { replace: true })
  }

  const verificationStatus = user?.dealer?.verificationStatus
  const isUnverified = Boolean(verificationStatus && verificationStatus !== 'verified')

  const queryString = useMemo(() => {
    const qs = new URLSearchParams()
    qs.set('page', String(page))
    qs.set('limit', '10')
    if (status && status !== 'all') qs.set('status', status)
    if (search.trim()) qs.set('search', search.trim())
    if (sort) qs.set('sort', sort)
    return qs.toString()
  }, [page, status, search, sort])

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['offers', 'deals', queryString],
    queryFn: () => api.get(`/offers/deals?${queryString}`),
    enabled: !isUnverified,
    staleTime: 0,
    refetchOnMount: 'always',
    placeholderData: (prev) => prev,
  })

  const items = data?.data?.items || []
  const summary = data?.data?.summary || {}
  const meta = data?.data?.meta

  const isForbidden = error?.response?.status === 403

  const handleExport = () => {
    if (!items.length) return
    exportDealsCsv(items)
    toast.success('Selected deals exported to CSV')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Won business"
        title="Selected deals"
        description="Manage winning quotations, confirm buyer purchase requests, upload proof of sale, and track group fulfillment."
        actions={(
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching || isUnverified}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={!items.length}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button variant="accent" size="sm" onClick={() => navigate('/dealer/offers')}>
              <GitCompareArrows className="h-4 w-4" /> My quotations
            </Button>
          </>
        )}
      />

      <VerificationRequiredNotice />

      {(isUnverified || isForbidden) ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-5">
          <AlertCircle className="h-5 w-5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink">Dealership verification required</p>
            <p className="text-xs text-muted">
              {error?.response?.data?.message || `Your dealership is currently ${verificationStatus || 'unverified'}. Complete verification to quote on groups and win deals.`}
            </p>
          </div>
          <Button size="sm" onClick={() => navigate('/dealer/verification')}>Complete verification</Button>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total won deals"
              value={summary.totalDeals ?? 0}
              icon={Handshake}
              tone="accent"
              sub={`${summary.activeDeals || 0} active · ${summary.completedDeals || 0} completed`}
            />
            <StatCard
              label="Needs your action"
              value={summary.needsActionDeals ?? 0}
              icon={AlertCircle}
              tone={(summary.needsActionDeals || 0) > 0 ? 'warning' : 'ink'}
              sub={`${summary.pendingConfirmations || 0} to confirm · ${summary.awaitingEvidence || 0} awaiting proof`}
            />
            <StatCard
              label="Verified purchases"
              value={summary.verifiedPurchases ?? 0}
              icon={CheckCircle2}
              tone="success"
              sub={`${summary.underReview || 0} under admin review`}
            />
            <StatCard
              label="Contract value"
              value={formatINR(summary.totalContractValue || 0, true)}
              icon={CircleDollarSign}
              tone="info"
              sub={`${formatINR(summary.verifiedRevenue || 0, true)} verified revenue`}
            />
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:flex-row lg:items-center lg:justify-between">
            <Tabs
              value={status}
              onChange={(val) => { setStatus(val); setPage(1) }}
              tabs={[
                { value: 'all', label: 'All deals', count: summary.totalDeals ?? 0 },
                { value: 'needs_action', label: 'Needs action', count: summary.needsActionDeals ?? 0 },
                { value: 'deal_selected', label: 'Active', count: summary.activeDeals ?? 0 },
                { value: 'completed', label: 'Completed', count: summary.completedDeals ?? 0 },
                { value: 'closed', label: 'Closed', count: summary.closedDeals ?? 0 },
              ]}
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[210px] flex-1 sm:w-60">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                  placeholder="Search group, model, city…"
                  className="h-10 w-full rounded-xl border border-line bg-canvas/50 pl-9 pr-3 text-xs text-ink outline-none transition focus:border-accent focus:bg-surface"
                />
              </div>
              <select
                value={sort}
                onChange={(e) => { setSort(e.target.value); setPage(1) }}
                className="h-10 rounded-xl border border-line bg-canvas/50 px-3 text-xs font-medium text-ink outline-none focus:border-accent"
              >
                <option value="newest">Recently selected</option>
                <option value="needs_action">Needs action first</option>
                <option value="deadline">Purchase deadline</option>
                <option value="value_desc">Highest deal value</option>
              </select>
            </div>
          </div>

          {/* Deals List */}
          {isError ? (
            <ErrorState onRetry={refetch} />
          ) : isLoading ? (
            <LoadingState label="Loading selected deals…" />
          ) : items.length ? (
            <>
              <div className="grid gap-5 lg:grid-cols-2">
                {items.map((g) => {
                  const ps = g.purchaseStats || {}
                  const offer = g.selectedOffer
                  const vehicleName = [g.vehicle?.manufacturer?.name, g.vehicle?.model, g.vehicle?.variant].filter(Boolean).join(' ')
                  const exShowroom = Number(g.vehicle?.exShowroomPrice || 0)
                  const savings = exShowroom > 0 && offer?.finalPrice ? Math.max(0, exShowroom - offer.finalPrice) : 0

                  return (
                    <div
                      key={g._id}
                      onClick={() => openDeal(g._id)}
                      className={cn(
                        'group flex cursor-pointer flex-col rounded-2xl border bg-surface p-5 transition hover:border-ink/30 hover:shadow-sm',
                        ps.needsDealerAction > 0 ? 'border-warning/40' : 'border-line'
                      )}
                    >
                      {/* Top row */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          {g.vehicle?.images?.[0]?.url ? (
                            <img src={g.vehicle.images[0].url} alt={vehicleName} className="h-12 w-16 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-success/10 text-success">
                              <Handshake className="h-5 w-5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-ink group-hover:text-accent-dark">{g.title}</h3>
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {vehicleName || 'Vehicle'}{g.vehicle?.year ? ` · ${g.vehicle.year}` : ''}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-muted">
                              <span className="inline-flex items-center gap-1"><UsersRound className="h-3 w-3" /> {g.memberCount} buyers</span>
                              {g.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {g.city}</span>}
                              {offer?.deliveryDays != null && <span className="inline-flex items-center gap-1"><Truck className="h-3 w-3" /> {offer.deliveryDays}d delivery</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <StatusBadge status={g.status} />
                          {ps.pendingConfirmation > 0 && (
                            <Badge tone="warning">{ps.pendingConfirmation} to confirm</Badge>
                          )}
                          {ps.pendingConfirmation === 0 && ps.awaitingEvidence > 0 && (
                            <Badge tone="info">{ps.awaitingEvidence} awaiting proof</Badge>
                          )}
                        </div>
                      </div>

                      {/* Pricing & Deadline Grid */}
                      <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-canvas/60 p-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Winning offer</p>
                          <p className="mt-0.5 text-sm font-extrabold text-ink">
                            {offer?.finalPrice != null ? formatINR(offer.finalPrice, true) : '—'}
                          </p>
                          <p className="text-[10px] text-muted">
                            {savings > 0 ? `Save ${formatINR(savings, true)}` : `v${(offer?.revisionCount || 0) + 1}`}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Deal value</p>
                          <p className="mt-0.5 text-sm font-extrabold text-ink">{formatINR(ps.potentialValue || 0, true)}</p>
                          <p className="text-[10px] text-muted">{formatINR(ps.verifiedValue || 0, true)} verified</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Purchase window</p>
                          <p className="mt-0.5 text-xs font-bold text-ink">{formatDate(g.purchaseDeadline)}</p>
                          <p className="text-[10px] font-medium text-accent-dark">{timeLeft(g.purchaseDeadline)}</p>
                        </div>
                      </div>

                      {/* Fulfillment progress */}
                      <div className="mt-4 space-y-2.5">
                        <Progress
                          value={ps.fulfillmentPercent || 0}
                          tone={ps.fulfillmentPercent === 100 ? 'success' : 'accent'}
                          label={`Buyer fulfillment (${ps.verified || 0}/${g.memberCount || 0} verified · ${ps.active || 0} initiated)`}
                        />
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span className={cn('rounded-md px-2 py-0.5 font-medium', ps.pendingConfirmation > 0 ? 'bg-amber-50 text-amber-800' : 'bg-canvas text-muted')}>
                            Pending confirm: {ps.pendingConfirmation || 0}
                          </span>
                          <span className={cn('rounded-md px-2 py-0.5 font-medium', ps.awaitingEvidence > 0 ? 'bg-sky-50 text-sky-800' : 'bg-canvas text-muted')}>
                            Awaiting proof: {ps.awaitingEvidence || 0}
                          </span>
                          <span className="rounded-md bg-canvas px-2 py-0.5 font-medium text-muted">
                            Under review: {ps.underReview || 0}
                          </span>
                          <span className={cn('rounded-md px-2 py-0.5 font-medium', ps.verified > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-canvas text-muted')}>
                            Verified: {ps.verified || 0}
                          </span>
                          <span className="rounded-md bg-canvas px-2 py-0.5 font-medium text-muted">
                            Not initiated: {ps.notInitiated || 0}
                          </span>
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                          <Clock className="h-3.5 w-3.5" /> Selected {formatDate(g.selectedAt)}
                        </span>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <Button size="sm" variant="outline" onClick={() => navigate(`/groups/${g._id}`)}>
                            Group
                          </Button>
                          <Button
                            size="sm"
                            variant={ps.pendingConfirmation > 0 ? 'accent' : 'primary'}
                            onClick={() => openDeal(g._id)}
                          >
                            {ps.pendingConfirmation > 0 ? `Confirm orders (${ps.pendingConfirmation})` : 'Manage deal'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="rounded-2xl border border-line bg-surface">
                <Pagination meta={meta} onPage={setPage} />
              </div>
            </>
          ) : (
            <EmptyState
              icon={Handshake}
              title={status === 'all' && !search.trim() ? 'No selected deals yet' : 'No matching deals'}
              description={
                status === 'all' && !search.trim()
                  ? 'When a buying group selects your quotation, it will appear here so you can confirm buyer purchases and submit proof of sale.'
                  : 'Try clearing your search or switching status filters.'
              }
              action={
                status !== 'all' || search.trim() ? (
                  <Button variant="outline" onClick={() => { setStatus('all'); setSearch(''); setPage(1) }}>
                    Reset filters
                  </Button>
                ) : (
                  <Button variant="accent" onClick={() => navigate('/dealer/groups')}>
                    Browse eligible groups
                  </Button>
                )
              }
            />
          )}
        </>
      )}

      <DealDetailModal
        open={Boolean(selectedDealId)}
        onOpenChange={(v) => { if (!v) closeDeal() }}
        groupId={selectedDealId}
      />
    </div>
  )
}
