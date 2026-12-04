import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Bookmark, CheckCircle2, ClipboardList, Filter, GitCompareArrows, LayoutGrid,
  RefreshCw, Search, Sparkles, X,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { useDebouncedValue } from '../../lib/hooks'
import { PageHeader, Tabs } from '../../components/ui/Misc'
import { StatCard } from '../../components/ui/Card'
import VerificationRequiredNotice from '../../components/VerificationRequiredNotice'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/ui/States'
import { Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { cn, getErrorMessage } from '../../lib/utils'
import { BODY_TYPES } from '../../lib/constants'
import OpportunityCard from './eligible/OpportunityCard'
import OpportunityDetailsModal from './eligible/OpportunityDetailsModal'
import SubmitQuotationModal from './eligible/SubmitQuotationModal'

const SORT_OPTIONS = [
  ['newest', 'Newest opportunities'],
  ['oldest', 'Oldest opportunities'],
  ['closing_soon', 'Closing soon'],
  ['quantity', 'Quantity required'],
]

const FILTER_DEFAULTS = {
  category: '', brand: '', location: '', condition: '', status: '', sort: 'newest',
}

function useOpportunities(params, enabled, fallbackToPreview = true) {
  return useQuery({
    queryKey: ['offers', 'eligible', params],
    enabled,
    placeholderData: (prev) => prev,
    refetchInterval: 15000,
    queryFn: async () => {
      try {
        return await api.get('/offers/eligible', { params })
      } catch (error) {
        const code = error?.response?.data?.code
        if (fallbackToPreview && error?.response?.status === 403 && code === 'VERIFICATION_REQUIRED') {
          return api.get('/offers/eligible/preview', { params })
        }
        throw error
      }
    },
  })
}

export default function EligibleGroupsPage() {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState(FILTER_DEFAULTS)
  const [detailsId, setDetailsId] = useState(null)
  const [quoteItem, setQuoteItem] = useState(null)
  const [savingId, setSavingId] = useState(null)
  const search = useDebouncedValue(searchInput.trim(), 350)

  const { data: verificationData, isFetched: verificationLoaded } = useQuery({
    queryKey: ['dealer', 'verification', 'status'],
    queryFn: () => api.get('/dealers/verification'),
    staleTime: 30000,
  })
  const verified = verificationData?.data?.verification?.status === 'verified'

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }))

  const params = useMemo(() => {
    const view = tab === 'saved' ? 'saved' : tab === 'quoted' ? 'active' : tab === 'closed' ? 'closed' : 'active'
    const qs = { view, sort: filters.sort }
    if (search) qs.search = search
    if (filters.category) qs.category = filters.category
    if (filters.brand) qs.brand = filters.brand
    if (filters.location) qs.location = filters.location
    if (filters.condition) qs.condition = filters.condition
    if (tab === 'quoted') qs.quotedOnly = true
    else if (filters.status) qs.status = filters.status
    return qs
  }, [tab, search, filters])

  const { data, isLoading, isFetching, isError, error, refetch } = useOpportunities(params, verificationLoaded)
  const { data: facetData } = useOpportunities({ view: 'active', sort: 'newest' }, verificationLoaded)

  const items = data?.data?.items || []
  const summary = data?.data?.summary || facetData?.data?.summary || {}
  const facets = facetData?.data?.items || []
  const brands = useMemo(() => [...new Set(facets.map((i) => i.vehicle?.manufacturer).filter(Boolean))].sort(), [facets])
  const locations = useMemo(() => [...new Set(facets.map((i) => i.location).filter(Boolean))].sort(), [facets])

  const hasFilters = Boolean(search || filters.category || filters.brand || filters.location || filters.condition || filters.status)

  useEffect(() => { setFilters((prev) => ({ ...prev, status: '' })) }, [tab])

  const save = useMutation({
    mutationFn: ({ id, saved }) => saved ? api.delete(`/offers/saved/${id}`) : api.post(`/offers/saved/${id}`),
    onMutate: ({ id }) => setSavingId(id),
    onSuccess: (_res, { saved }) => {
      toast.success(saved ? 'Removed from saved opportunities' : 'Opportunity saved')
      queryClient.invalidateQueries({ queryKey: ['offers'] })
    },
    onError: (e) => toast.error(getErrorMessage(e) || 'Could not update saved opportunities'),
    onSettled: () => setSavingId(null),
  })

  const resetFilters = () => { setSearchInput(''); setFilters(FILTER_DEFAULTS) }

  const tabs = [
    { value: 'all', label: 'All opportunities', count: summary.total },
    { value: 'saved', label: 'Saved', count: summary.savedCount },
    { value: 'quoted', label: 'Quoted', count: summary.quotedCount },
    { value: 'closed', label: 'Recently closed' },
  ]

  const emptyState = (() => {
    if (hasFilters) {
      return <EmptyState
        icon={Filter}
        title="No opportunities match your filters"
        description="Try a different search term or clear the filters to see all available opportunities."
        action={<Button variant="outline" size="sm" onClick={resetFilters}><X className="h-4 w-4" /> Clear filters</Button>}
      />
    }
    if (tab === 'saved') {
      return <EmptyState icon={Bookmark} title="No saved opportunities" description="Bookmark an opportunity to keep it here for quick access. Saved opportunities stay after a refresh." action={<Button size="sm" onClick={() => setTab('all')}>Browse opportunities</Button>} />
    }
    if (tab === 'quoted') {
      return <EmptyState icon={GitCompareArrows} title="No quotations submitted yet" description="When you submit a quotation for an eligible group, it will appear here and in My Quotations." action={<Button size="sm" onClick={() => setTab('all')}>Find opportunities</Button>} />
    }
    if (tab === 'closed') {
      return <EmptyState icon={ClipboardList} title="No recently closed opportunities" description="Groups that have stopped accepting quotations appear here briefly for reference." />
    }
    return <EmptyState
      icon={ClipboardList}
      title="No eligible groups right now"
      description="Groups appear here once they reach their target membership and lock for dealer quotations. This list refreshes automatically."
      action={<Button size="sm" variant="outline" onClick={() => refetch()}><RefreshCw className="h-4 w-4" /> Refresh</Button>}
    />
  })()

  return (
    <div>
      <PageHeader
        eyebrow="Opportunity marketplace"
        title="Eligible Groups"
        description="Verified buying groups that have reached their target and are actively seeking dealer quotations. Review requirements, save opportunities and submit your offer."
        actions={<Button variant="outline" size="sm" onClick={() => refetch()} loading={isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>}
      />

      <VerificationRequiredNotice />

      {!verified && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-info/20 bg-info/5 p-4">
          <Sparkles className="h-5 w-5 shrink-0 text-info" />
          <p className="flex-1 text-xs text-muted">
            You can browse active opportunities below. Quotation submission unlocks once your dealership is verified.
          </p>
          <Link to="/dealer/verification" className="text-xs font-bold text-accent-dark hover:underline">Verification →</Link>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Available opportunities" value={summary.total ?? '—'} sub="Locked & accepting quotations" icon={LayoutGrid} tone="accent" />
        <StatCard label="New this week" value={summary.newCount ?? '—'} sub="Freshly locked groups" icon={Sparkles} tone="info" />
        <StatCard label="Already quoted" value={summary.quotedCount ?? '—'} sub="Your submitted quotations" icon={CheckCircle2} tone="success" />
        <StatCard label="Saved opportunities" value={summary.savedCount ?? '—'} sub="Your bookmarked groups" icon={Bookmark} tone="ink" />
      </div>

      <div className="mb-4 rounded-2xl border border-line bg-surface p-3 shadow-soft">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by group reference, brand, model, year or location"
              className="h-11 w-full rounded-xl border border-line bg-canvas/50 pl-10 pr-9 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
            {searchInput && <button type="button" onClick={() => setSearchInput('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="Clear search"><X className="h-4 w-4" /></button>}
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap">
            <Select value={filters.category} onChange={(e) => setFilter('category', e.target.value)} className="h-11 py-0 text-xs lg:w-36" aria-label="Vehicle category">
              <option value="">All categories</option>
              {BODY_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
            <Select value={filters.brand} onChange={(e) => setFilter('brand', e.target.value)} className="h-11 py-0 text-xs lg:w-36" aria-label="Brand">
              <option value="">All brands</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
            <Select value={filters.location} onChange={(e) => setFilter('location', e.target.value)} className="h-11 py-0 text-xs lg:w-36" aria-label="Location">
              <option value="">All locations</option>
              {locations.map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
            <Select value={filters.condition} onChange={(e) => setFilter('condition', e.target.value)} className="h-11 py-0 text-xs lg:w-40" aria-label="Vehicle condition">
              <option value="">All conditions</option>
              <option value="current_year">Current model year</option>
              <option value="older">Earlier model years</option>
            </Select>
            <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className="h-11 py-0 text-xs lg:w-40" aria-label="Opportunity status">
              <option value="">All statuses</option>
              <option value="open">Open for quotations</option>
              <option value="new">New opportunities</option>
              <option value="closing_soon">Closing soon</option>
              <option value="quoted">Already quoted</option>
            </Select>
            <Select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)} className="h-11 py-0 text-xs lg:w-44" aria-label="Sort opportunities">
              {SORT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </div>
        </div>
        {hasFilters && (
          <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[11px] text-muted">
            <Filter className="h-3.5 w-3.5" /> Filters are active.
            <button type="button" onClick={resetFilters} className="font-bold text-accent-dark hover:underline">Clear all</button>
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} value={tab} onChange={setTab} className="max-w-full flex-1" />
        <p className="text-[11px] text-muted">
          {isFetching ? 'Updating…' : `${items.length} ${items.length === 1 ? 'opportunity' : 'opportunities'} shown`}
        </p>
      </div>

      {isError ? (
        <ErrorState message={getErrorMessage(error) || 'Could not load opportunities.'} onRetry={refetch} />
      ) : isLoading || !verificationLoaded ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}</div>
      ) : items.length ? (
        <div className={cn('grid gap-5 md:grid-cols-2 xl:grid-cols-3', isFetching && 'opacity-70 transition-opacity')}>
          {items.map((item) => (
            <OpportunityCard
              key={item._id}
              item={item}
              verified={verified}
              saving={savingId === item._id}
              onDetails={(g) => setDetailsId(g._id)}
              onSubmit={(g) => { setDetailsId(null); setQuoteItem(g) }}
              onToggleSave={(g) => save.mutate({ id: g._id, saved: g.saved })}
            />
          ))}
        </div>
      ) : emptyState}

      {detailsId && (
        <OpportunityDetailsModal
          opportunityId={detailsId}
          verified={verified}
          saving={savingId === detailsId}
          onClose={() => setDetailsId(null)}
          onSubmit={(g) => { setDetailsId(null); setQuoteItem(g) }}
          onToggleSave={(g) => save.mutate({ id: g._id, saved: g.saved })}
        />
      )}

      {quoteItem && (
        <SubmitQuotationModal
          opportunity={quoteItem}
          open={Boolean(quoteItem)}
          verified={verified}
          onClose={() => setQuoteItem(null)}
          onSubmitted={() => queryClient.invalidateQueries({ queryKey: ['offers'] })}
        />
      )}
    </div>
  )
}
