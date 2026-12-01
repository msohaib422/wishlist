import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, X, ReceiptText, ArrowUpDown, Download, FileCheck2, Clock3, CheckCircle2, Ban } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import { Select, Input } from '../../components/ui/Input'
import { EmptyState, ErrorState, SkeletonTable } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { formatDate, formatDateTime } from '../../lib/utils'
import { PurchaseStatus, Money, STATUS_OPTIONS } from './purchases/shared'
import PurchaseDetailsModal from './purchases/PurchaseDetailsModal'
import InitiatePurchaseModal from './purchases/InitiatePurchaseModal'

const PAGE_SIZE = 10

const METRICS = [
  { key: 'total', label: 'Total purchases', icon: ReceiptText },
  { key: 'initiated', label: 'Initiated', icon: FileCheck2, status: 'initiated' },
  { key: 'pending_dealer_confirmation', label: 'Awaiting dealer', icon: Clock3, status: 'pending_dealer_confirmation' },
  { key: 'evidence_submitted', label: 'Awaiting verification', icon: Clock3, status: 'evidence_submitted', combine: ['under_verification'] },
  { key: 'verified', label: 'Verified', icon: CheckCircle2, status: 'verified' },
  { key: 'cancelled', label: 'Cancelled', icon: Ban, status: 'cancelled' },
]

const DISTRIBUTION = [
  { key: 'verified', label: 'Verified', color: 'bg-emerald-500' },
  { key: 'under_verification', label: 'In review', color: 'bg-amber-400' },
  { key: 'evidence_submitted', label: 'Awaiting review', color: 'bg-sky-400' },
  { key: 'pending_dealer_confirmation', label: 'With dealer', color: 'bg-indigo-400' },
  { key: 'initiated', label: 'Initiated', color: 'bg-slate-400' },
  { key: 'cancelled', label: 'Cancelled', color: 'bg-rose-400' },
]

function MetricButton({ label, value, icon: Icon, active, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`group relative border border-line bg-surface px-4 py-3 text-left transition hover:border-accent/40 hover:bg-canvas/70 ${active ? 'border-accent/50 bg-canvas/70 shadow-[inset_0_2px_0_0_#c8a24a]' : ''}`}>
      <span className="absolute inset-x-0 top-0 h-0.5 bg-accent opacity-0 transition group-hover:opacity-100" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</span>
        <Icon className="h-3.5 w-3.5 text-muted" />
      </div>
      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">{value ?? 0}</p>
    </button>
  )
}

async function downloadInvoice(id, name) {
  const blob = await api.get(`/purchases/${id}/invoice/pdf`, { responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name || 'invoice'}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function Row({ purchase: p, onView, onDownload }) {
  const vehicle = p.vehicle || p.group?.vehicle || {}
  return (
    <>
      <tr className="cursor-pointer border-b border-line/70 transition hover:bg-canvas/60" onClick={() => onView(p)}>
        <td className="px-4 py-3 font-mono text-[11px] font-bold text-ink">{String(p._id).slice(-8).toUpperCase()}</td>
        <td className="px-4 py-3">
          <p className="max-w-[180px] truncate text-xs font-bold text-ink" title={p.group?.title}>{p.group?.title || '—'}</p>
          <p className="mt-0.5 truncate text-[10px] text-muted">{[vehicle.manufacturer?.name, vehicle.model].filter(Boolean).join(' ') || 'Vehicle'}</p>
        </td>
        <td className="px-4 py-3">
          <p className="max-w-[160px] truncate text-xs font-medium text-ink" title={p.dealer?.businessName}>{p.dealer?.businessName || '—'}</p>
          <p className="mt-0.5 truncate text-[10px] text-muted">{p.buyer?.name || '—'}</p>
        </td>
        <td className="px-4 py-3">
          <p className="font-mono text-[11px] text-muted">{String(p.offer?._id || p.offer || '').slice(-8).toUpperCase()}</p>
          <p className="mt-0.5 text-[10px] text-muted">v{(p.offer?.revisionCount || 0) + 1}</p>
        </td>
        <td className="px-4 py-3 text-right"><Money value={p.totalAmount} currency={p.agreedTerms?.currency} className="text-xs font-bold text-ink" /></td>
        <td className="px-4 py-3 text-[11px] text-ink-soft"><span className="block">{p.quotationSnapshot?.estimatedDeliveryTimeframe || `${p.quotationSnapshot?.deliveryDays ?? p.deliveryDays ?? '—'} days`}</span></td>
        <td className="px-4 py-3"><PurchaseStatus status={p.status} /></td>
        <td className="px-4 py-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft"><FileCheck2 className="h-3.5 w-3.5" />{p.evidence?.length || 0}</span>
        </td>
        <td className="px-4 py-3 text-[11px] text-muted">{formatDate(p.createdAt)}</td>
        <td className="px-4 py-3 text-[11px] text-muted">{formatDateTime(p.updatedAt)}</td>
        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
          <div className="flex justify-end gap-1">
            <button type="button" onClick={() => onView(p)} className="rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-ink transition hover:bg-canvas">Review</button>
            {p.invoice && <button type="button" onClick={() => onDownload(p)} title="Download dealer invoice" className="rounded-lg border border-line bg-surface p-1.5 text-muted transition hover:bg-canvas hover:text-ink"><Download className="h-3.5 w-3.5" /></button>}
          </div>
        </td>
      </tr>
    </>
  )
}

export default function AdminPurchasesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ status: '', from: '', to: '', sort: 'createdAt', order: 'desc' })
  const [viewing, setViewing] = useState(null)
  const [viewTab, setViewTab] = useState('overview')
  const [initiating, setInitiating] = useState(false)

  useEffect(() => { setPage(1) }, [search, filters])

  const query = useMemo(() => {
    const qs = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort: filters.sort, order: filters.order })
    if (search.trim()) qs.set('search', search.trim())
    for (const key of ['status', 'from', 'to']) if (filters[key]) qs.set(key, filters[key])
    return qs.toString()
  }, [page, search, filters])

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['admin-purchases', query],
    queryFn: () => api.get(`/admin/purchases?${query}`),
    placeholderData: (prev) => prev,
  })
  const { data: overviewData } = useQuery({ queryKey: ['admin-purchase-overview'], queryFn: () => api.get('/admin/purchases/overview') })

  const purchases = data?.data || []
  const meta = data?.meta || null
  const overview = overviewData?.data?.overview || {}
  const total = Number(overview.total || 0)
  const activeFilters = Boolean(search || filters.status || filters.from || filters.to)

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }))
  const clearAll = () => { setFilters({ status: '', from: '', to: '', sort: 'createdAt', order: 'desc' }); setSearch(''); setPage(1) }
  const openView = (p, tab = 'overview') => { setViewTab(tab); setViewing(p._id) }
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-purchases'] })
    queryClient.invalidateQueries({ queryKey: ['admin-purchase-overview'] })
  }

  const awaiting = (overview.evidence_submitted || 0) + (overview.under_verification || 0)

  return (
    <div className="purchases-light max-w-full">
      <PageHeader
        eyebrow="Finance · Dealership operations"
        title="Purchase verification"
        description="A complete financial record of group purchases — dealer confirmation, transaction evidence, verification and immutable dealer invoices."
        actions={<Button variant="accent" size="sm" onClick={() => setInitiating(true)}><Plus className="h-4 w-4" /> Initiate purchase</Button>}
      />

      {/* financial overview — a single instrument panel, not a grid of generic cards */}
      <section className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
        <div className="flex flex-wrap items-end justify-between gap-6 px-5 py-5 sm:px-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">Verified purchase value</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-tight tabular-nums text-ink sm:text-4xl"><Money value={overview.totalVerifiedValue || 0} /></p>
            <p className="mt-1 text-[11px] text-muted">{overview.verified || 0} verified sale{(overview.verified || 0) === 1 ? '' : 's'} · amounts snapshotted at initiation</p>
          </div>
          <div className="min-w-[220px] flex-1 sm:max-w-sm">
            <div className="flex justify-between text-[10px] uppercase tracking-wider text-muted"><span>Portfolio mix</span><span>{total} record{total === 1 ? '' : 's'}</span></div>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-canvas">
              {DISTRIBUTION.map((d) => {
                const share = total ? ((overview[d.key] || 0) / total) * 100 : 0
                return share > 0 ? <span key={d.key} className={d.color} style={{ width: `${share}%` }} title={`${d.label}: ${overview[d.key] || 0}`} /> : null
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
              {DISTRIBUTION.filter((d) => overview[d.key]).map((d) => <span key={d.key} className="flex items-center gap-1 text-[10px] text-muted"><span className={`h-1.5 w-1.5 rounded-full ${d.color}`} />{d.label} {overview[d.key]}</span>)}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-line sm:grid-cols-3 lg:grid-cols-6">
          {METRICS.map((m) => (
            <button key={m.key} type="button" onClick={() => setFilters((f) => ({ ...f, status: f.status === m.status ? '' : (m.status || '') }))}
              className="border-r border-line px-4 py-3 text-left last:border-r-0 hover:bg-canvas/70">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{m.label}</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-ink">{m.combine ? awaiting : (overview[m.key] || 0)}</p>
            </button>
          ))}
        </div>
      </section>

      {/* toolbar */}
      <div className="mb-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search purchase ID, group or dealer…" aria-label="Search purchases"
              className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-9 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/20" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-canvas hover:text-ink"><X className="h-4 w-4" /></button>}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex">
            <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Status" className="h-10 w-full py-0 text-xs lg:w-44"><option value="">All statuses</option>{STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
            <Input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} aria-label="From date" className="h-10 w-full py-0 text-xs" />
            <Input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} aria-label="To date" className="h-10 w-full py-0 text-xs" />
            <Select value={filters.sort} onChange={(e) => setFilter('sort', e.target.value)} aria-label="Sort by" className="h-10 w-full py-0 text-xs lg:w-36"><option value="createdAt">Date</option><option value="totalAmount">Price</option><option value="status">Status</option></Select>
            <button type="button" onClick={() => setFilter('order', filters.order === 'desc' ? 'asc' : 'desc')} className="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:bg-canvas"><ArrowUpDown className="h-3.5 w-3.5" />{filters.order === 'desc' ? 'Desc' : 'Asc'}</button>
          </div>
        </div>
        {activeFilters && <button type="button" onClick={clearAll} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"><X className="h-3.5 w-3.5" /> Clear all filters</button>}
      </div>

      {meta && !isLoading && <p className="mb-3 text-xs text-muted"><span className="font-semibold text-ink">{meta.total}</span> purchase{meta.total === 1 ? '' : 's'}{isFetching ? ' · updating…' : ''}</p>}

      {isError ? <ErrorState message="Could not load purchases." onRetry={refetch} /> : isLoading ? <div className="rounded-2xl border border-line bg-surface p-4"><SkeletonTable rows={8} /></div> : purchases.length === 0 ? (
        <EmptyState title={activeFilters ? 'No purchases match your filters' : 'No purchases recorded'} description={activeFilters ? 'Try a different search or date range.' : 'Purchases created from selected quotations will appear here.'} action={activeFilters ? <Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button> : <Button size="sm" onClick={() => setInitiating(true)}><Plus className="h-4 w-4" /> Initiate purchase</Button>} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <th className="px-4 py-3">Purchase ID</th><th className="px-4 py-3">Group</th><th className="px-4 py-3">Dealer</th><th className="px-4 py-3">Quotation</th>
                  <th className="px-4 py-3 text-right">Final price</th><th className="px-4 py-3">Delivery</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3">Initiated</th><th className="px-4 py-3">Last updated</th><th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => <Row key={p._id} purchase={p} onView={(x) => openView(x)} onDownload={(x) => downloadInvoice(x._id, x.invoice?.invoiceNumber).catch((e) => toast.error(e.response?.data?.message || 'Download failed'))} />)}
              </tbody>
            </table>
          </div>
          <Pagination meta={meta} onPage={setPage} />
        </div>
      )}

      <p className="mt-4 text-[11px] text-muted">Financial integrity: every status change is audited, evidence is never deleted, and each verified purchase issues exactly one immutable dealer invoice with append-only credit notes.</p>

      <PurchaseDetailsModal open={Boolean(viewing)} onOpenChange={(v) => !v && setViewing(null)} purchaseId={viewing} initialTab={viewTab} onDone={refresh} />
      <InitiatePurchaseModal open={initiating} onOpenChange={setInitiating} onDone={refresh} />
    </div>
  )
}
