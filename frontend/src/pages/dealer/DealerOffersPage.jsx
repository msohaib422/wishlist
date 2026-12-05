import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowRight, Ban, CheckCircle2, CircleDollarSign, ClipboardList, Filter, GitCompareArrows,
  History, Pencil, RefreshCw, Search, X, Archive, Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useDebouncedValue } from '../../lib/hooks'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, SkeletonTable } from '../../components/ui/States'
import { Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { cn, formatDate, getErrorMessage } from '../../lib/utils'
import QuotationActionsMenu from './quotations/QuotationActionsMenu'
import QuotationDetailsModal from './quotations/QuotationDetailsModal'
import ReviseQuotationModal from './quotations/ReviseQuotationModal'
import QuotationErrorBoundary from './quotations/QuotationErrorBoundary'
import QuotationTable from './quotations/QuotationTable'
import {
  STATUS_INFO, currentVersion, quotationMoney, groupReference,
  deletionRule, revisionRule, withdrawalRule,
} from './quotations/shared'

const SORT_OPTIONS = [
  ['newest', 'Newest submitted'],
  ['oldest', 'Oldest submitted'],
  ['price_high', 'Highest quotation price'],
  ['price_low', 'Lowest quotation price'],
  ['revised', 'Recently revised'],
]

const METRICS = [
  { key: 'all', label: 'Total quotations', icon: ClipboardList, tone: 'ink', filter: 'all' },
  { key: 'active', label: 'Active', icon: CheckCircle2, tone: 'success', filter: 'active' },
  { key: 'selected', label: 'Selected', icon: History, tone: 'accent', filter: 'selected' },
  { key: 'not_selected', label: 'Not selected', icon: Ban, tone: 'muted', filter: 'not_selected' },
  { key: 'withdrawnOrExpired', label: 'Withdrawn / expired', icon: CircleDollarSign, tone: 'warning', filter: 'closed' },
]

function MetricCard({ metric, value, active, onClick }) {
  const Icon = metric.icon
  const tones = {
    ink: 'bg-ink/5 text-ink', success: 'bg-success/10 text-success', accent: 'bg-accent/15 text-accent-dark',
    muted: 'bg-slate-100 text-slate-600', warning: 'bg-warning/10 text-warning',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center justify-between gap-3 rounded-2xl border bg-surface p-4 text-left transition hover:border-accent/40 hover:shadow-soft',
        active ? 'border-accent/50 ring-1 ring-accent/30' : 'border-line'
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[11px] font-medium text-muted">{metric.label}</p>
        <p className="mt-1 text-xl font-extrabold tracking-tight text-ink">{value ?? '—'}</p>
      </div>
      <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', tones[metric.tone])}><Icon className="h-4 w-4" /></span>
    </button>
  )
}

export default function DealerOffersPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [searchInput, setSearchInput] = useState('')
  const [detailId, setDetailId] = useState(null)
  const [detailTab, setDetailTab] = useState('overview')
  const [revising, setRevising] = useState(null)
  const [withdrawing, setWithdrawing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [reason, setReason] = useState('')
  const search = useDebouncedValue(searchInput.trim(), 350)

  useEffect(() => { setPage(1) }, [status, sort, search])

  const queryString = useMemo(() => {
    const qs = new URLSearchParams({ page: String(page), limit: '10', status, sort })
    if (search) qs.set('search', search)
    return qs.toString()
  }, [page, status, sort, search])

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['offers', 'mine', queryString],
    queryFn: () => api.get(`/offers/mine?${queryString}`),
    placeholderData: (prev) => prev,
  })

  const withdraw = useMutation({
    mutationFn: ({ id, reason }) => api.post(`/offers/${id}/withdraw`, { reason }),
    onSuccess: () => {
      toast.success('Quotation withdrawn. Your quotation and its version history remain preserved.')
      setWithdrawing(null)
      setReason('')
      queryClient.invalidateQueries({ queryKey: ['offers'] })
    },
    onError: (e) => toast.error(getErrorMessage(e) || 'Could not withdraw quotation'),
  })

  const remove = useMutation({
    mutationFn: () => api.delete(`/offers/${deleting._id}`),
    onSuccess: () => {
      toast.success('Quotation deleted. Its version history and votes are preserved.')
      setDeleting(null)
      queryClient.invalidateQueries({ queryKey: ['offers'] })
    },
    onError: (e) => toast.error(getErrorMessage(e) || 'Could not delete quotation'),
  })

  const offers = data?.data || []
  const meta = data?.meta || {}
  const summary = meta.summary || {}
  const hasFilters = Boolean(search || status !== 'all' || sort !== 'newest')

  const clearFilters = () => { setSearchInput(''); setStatus('all'); setSort('newest'); setPage(1) }

  const columns = [
    {
      key: 'group', header: 'Group', render: (r) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-ink">{r.group?.title || 'Group no longer available'}</p>
          <p className="mt-0.5 truncate text-[11px] text-muted">{r.group ? `${groupReference(r.group._id)} · ${r.group.vehicle?.manufacturer?.name || ''} ${r.group.vehicle?.model || ''}`.trim() : 'Archived quotation'}</p>
        </div>
      ),
    },
    {
      key: 'price', header: 'Final price', render: (r) => (
        <div><span className="font-bold text-ink">{quotationMoney(r.finalPrice, r.currency)}</span><p className="text-[10px] text-muted">{r.currency || 'PKR'}</p></div>
      ),
    },
    { key: 'delivery', header: 'Delivery', render: (r) => <span className="whitespace-nowrap text-xs">{r.deliveryDays} days</span> },
    { key: 'version', header: 'Version', render: (r) => <span className="rounded-md bg-canvas px-2 py-1 text-[10px] font-bold text-ink-soft">v{currentVersion(r)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'submitted', header: 'Submitted', render: (r) => <span className="whitespace-nowrap text-xs">{formatDate(r.createdAt)}</span> },
    {
      key: 'actions', header: 'Actions', className: 'text-right', render: (r) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <QuotationActionsMenu
            offer={r}
            onView={(o) => { setDetailId(o._id); setDetailTab('overview') }}
            onHistory={(o) => { setDetailId(o._id); setDetailTab('history') }}
            onRevise={(o) => setRevising(o)}
            onWithdraw={(o) => { setWithdrawing(o); setReason('') }}
            onDelete={(o) => setDeleting(o)}
          />
        </div>
      ),
    },
  ]

  const emptyState = (() => {
    if (hasFilters) {
      return <EmptyState
        icon={Filter}
        title="No quotations match your filters"
        description="Try a different search term or clear the filters to see all of your submitted quotations."
        action={<Button variant="outline" size="sm" onClick={clearFilters}><X className="h-4 w-4" /> Clear filters</Button>}
      />
    }
    return <EmptyState
      icon={GitCompareArrows}
      title="No quotations submitted yet"
      description="Your submitted quotations will appear here. Explore eligible buying groups to discover opportunities and send your first quotation."
      action={<Link to="/dealer/groups" className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-soft">Explore eligible groups <ArrowRight className="h-3.5 w-3.5" /></Link>}
    />
  })()

  const detailOffer = offers.find((o) => o._id === detailId) || (detailId ? { _id: detailId } : null)

  return (
    <div>
      <PageHeader
        eyebrow="Sales pipeline"
        title="My Quotations"
        description="Track your submitted quotations, manage revisions, and monitor your participation in buying groups."
        actions={<Button variant="outline" size="sm" onClick={() => refetch()} loading={isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>}
      />

      <VerificationRequiredNotice />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {METRICS.map((m) => (
          <MetricCard
            key={m.key}
            metric={m}
            value={summary[m.key === 'all' ? 'total' : m.key]}
            active={m.filter === 'all' ? status === 'all' && !search : status === m.filter}
            onClick={() => { setStatus(m.filter); setPage(1) }}
          />
        ))}
      </div>

      <div className="mb-4 rounded-2xl border border-line bg-surface p-3 shadow-soft">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by group name, reference, brand or model"
              className="h-11 w-full rounded-xl border border-line bg-canvas/50 pl-10 pr-9 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
            {searchInput && <button type="button" onClick={() => setSearchInput('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"><X className="h-4 w-4" /></button>}
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-11 py-0 text-xs lg:w-40" aria-label="Filter by status">
              <option value="all">All statuses</option>
              {Object.entries(STATUS_INFO).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
              <option value="closed">Withdrawn / expired</option>
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-11 py-0 text-xs lg:w-48" aria-label="Sort quotations">
              {SORT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
            {hasFilters && <Button variant="ghost" size="sm" onClick={clearFilters} className="h-11"><X className="h-4 w-4" /> Clear</Button>}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
          <span>{isFetching ? 'Updating…' : `${meta.total || 0} ${meta.total === 1 ? 'quotation' : 'quotations'} found`}</span>
          <span>Eligible Groups → <Link to="/dealer/groups" className="font-bold text-accent-dark hover:underline">Find opportunities</Link></span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {isLoading ? <SkeletonTable rows={6} /> : isError ? (
          <ErrorState message={getErrorMessage(error) || 'Could not load your quotations.'} onRetry={refetch} />
        ) : (
          <div className={cn('transition-opacity', isFetching && 'opacity-70')}>
            <QuotationTable columns={columns} data={offers} onRowClick={(r) => { setDetailId(r._id); setDetailTab('overview') }} empty={emptyState} />
            {offers.length > 0 && <Pagination meta={meta} onPage={setPage} />}
          </div>
        )}
      </div>

      {detailOffer && (
        <QuotationErrorBoundary key={`detail-${detailId}-${detailTab}`} onClose={() => setDetailId(null)}>
          <QuotationDetailsModal
            quotation={detailOffer}
            initialTab={detailTab}
            onClose={() => setDetailId(null)}
            onRevise={(o) => { setDetailId(null); setRevising(offers.find((x) => x._id === o._id) || o) }}
            onWithdraw={(o) => { setDetailId(null); setWithdrawing(offers.find((x) => x._id === o._id) || o); setReason('') }}
          />
        </QuotationErrorBoundary>
      )}

      {revising && (
        <QuotationErrorBoundary key={`revise-${revising._id}`} onClose={() => setRevising(null)}>
          <ReviseQuotationModal offer={revising} onClose={() => setRevising(null)} />
        </QuotationErrorBoundary>
      )}

      <QuotationErrorBoundary key={`withdraw-${withdrawing?._id || 'none'}`} onClose={() => setWithdrawing(null)}>
      <Modal
        open={Boolean(withdrawing)}
        onOpenChange={(open) => !open && setWithdrawing(null)}
        title="Withdraw this quotation?"
        size="md"
        footer={<>
          <Button variant="ghost" onClick={() => setWithdrawing(null)}>Cancel</Button>
          <Button variant="danger" loading={withdraw.isPending} onClick={() => withdraw.mutate({ id: withdrawing._id, reason })}>Withdraw quotation</Button>
        </>}
      >
        {withdrawing && !withdrawalRule(withdrawing).allowed ? (
          <p className="text-sm text-danger">{withdrawalRule(withdrawing).reason}</p>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-muted">
              The group will no longer see this quotation and it cannot be revived. Your original quotation and all saved versions remain in history for audit.
            </p>
            <div className="mt-4">
              <Textarea label="Reason (optional)" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why are you withdrawing?" />
            </div>
          </>
        )}
      </Modal>
      </QuotationErrorBoundary>

      <Modal
        open={Boolean(deleting)}
        onOpenChange={(open) => { if (!open) setDeleting(null) }}
        title="Delete this quotation?"
        size="sm"
        dismissible
        footer={<>
          <Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}><Archive className="h-4 w-4" /> Delete quotation</Button>
        </>}
      >
        {deleting && !deletionRule(deleting).allowed ? (
          <p className="text-sm text-danger">{deletionRule(deleting).reason}</p>
        ) : (
          <div className="space-y-3 text-sm text-muted">
            <p className="flex items-start gap-2"><Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" /><span>The quotation will be removed from your list only. It is not hard-deleted.</span></p>
            <p>All saved versions, member votes and selection history remain preserved for audit. Only this quotation is affected.</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
