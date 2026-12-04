import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import {
  ChartNoAxesCombined, TrendingUp, Star, RefreshCw, Download, Calendar,
  AlertCircle, ClipboardList, ShoppingCart, ArrowRight, ReceiptText,
  Clock, BadgeDollarSign, Tag, CarFront,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Tabs } from '../../components/ui/Misc'
import { StatCard, Card, CardHeader, CardBody } from '../../components/ui/Card'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States'
import DataTable from '../../components/ui/DataTable'
import Button from '../../components/ui/Button'
import { formatDate, formatINR, titleCase, cn } from '../../lib/utils'

const COLORS = ['#c8a24a', '#16a34a', '#2563eb', '#d97706', '#dc2626', '#94a3b8']

const PRESETS = [
  { id: 'all', label: 'All time', days: null },
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
  { id: 'ytd', label: 'This year', days: 'ytd' },
]

function isoDate(d) {
  return d.toISOString().slice(0, 10)
}

function presetDates(preset) {
  if (!preset || preset.days === null) return { from: '', to: '' }
  const today = new Date()
  const to = isoDate(today)
  if (preset.days === 'ytd') {
    return { from: `${today.getUTCFullYear()}-01-01`, to }
  }
  const start = new Date(today.getTime() - (preset.days - 1) * 86400000)
  return { from: isoDate(start), to }
}

function escapeCsv(val) {
  const s = String(val ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function exportAnalyticsCsv(a, range) {
  const lines = []
  lines.push(['Section', 'Metric', 'Value'].map(escapeCsv).join(','))
  lines.push(['Period', 'From', range.from || 'All time'].map(escapeCsv).join(','))
  lines.push(['Period', 'To', range.to || 'Present'].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Total Submitted', a?.quotations?.total ?? 0].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Revisions', a?.quotations?.revisions ?? 0].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Deals Won', a?.selectedDeals ?? 0].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Win Rate (%)', a?.quotations?.winRate ?? 0].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Average Final Price', a?.quotations?.averageFinalPrice ?? ''].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Average Discount', a?.quotations?.averageDiscount ?? ''].map(escapeCsv).join(','))
  lines.push(['Quotations', 'Average Delivery Days', a?.quotations?.averageDeliveryDays ?? ''].map(escapeCsv).join(','))
  lines.push(['Sales', 'Verified Sales', a?.verifiedSales ?? 0].map(escapeCsv).join(','))
  lines.push(['Sales', 'Total Units Sold', a?.sales?.totalUnitsSold ?? 0].map(escapeCsv).join(','))
  lines.push(['Sales', 'Verified Sales Volume', a?.sales?.salesVolume ?? 0].map(escapeCsv).join(','))
  lines.push(['Sales', 'Average Sale Value', a?.sales?.averageSaleValue ?? 0].map(escapeCsv).join(','))
  lines.push(['Billing', 'Total Billed', a?.billing?.totalBilled ?? 0].map(escapeCsv).join(','))
  lines.push(['Billing', 'Collected', a?.billing?.totalPaid ?? 0].map(escapeCsv).join(','))
  lines.push(['Billing', 'Outstanding', a?.billing?.outstanding ?? 0].map(escapeCsv).join(','))
  lines.push(['Rating', 'Average Rating', a?.rating?.average ?? 0].map(escapeCsv).join(','))
  lines.push(['Rating', 'Review Count', a?.rating?.count ?? 0].map(escapeCsv).join(','))

  if (a?.timeline?.length) {
    lines.push('')
    lines.push(['Timeline Period', 'Quotations', 'Deals Won', 'Purchases Initiated', 'Verified Sales', 'Sales Volume', 'Fees Billed', 'Fees Paid'].map(escapeCsv).join(','))
    for (const row of a.timeline) {
      lines.push([row.period, row.quotations, row.dealsWon, row.purchasesInitiated, row.verifiedSales, row.salesVolume, row.feesBilled, row.feesPaid].map(escapeCsv).join(','))
    }
  }

  if (a?.vehicleBreakdown?.length) {
    lines.push('')
    lines.push(['Vehicle', 'Quotations', 'Deals Won', 'Win Rate (%)', 'Avg Quoted Price', 'Verified Sales', 'Sales Volume'].map(escapeCsv).join(','))
    for (const v of a.vehicleBreakdown) {
      lines.push([v.name, v.quotesCount, v.wonCount, v.winRate, v.avgQuotedPrice ?? '', v.verifiedSalesCount, v.salesVolume].map(escapeCsv).join(','))
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `dealer-analytics-${isoDate(new Date())}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export default function DealerAnalyticsPage() {
  const navigate = useNavigate()
  const [preset, setPreset] = useState('all')
  const [range, setRange] = useState({ from: '', to: '' })
  const [granularity, setGranularity] = useState('auto')
  const [trendTab, setTrendTab] = useState('activity')

  const queryString = useMemo(() => {
    const qs = new URLSearchParams()
    if (range.from) qs.set('from', range.from)
    if (range.to) qs.set('to', range.to)
    if (granularity !== 'auto') qs.set('granularity', granularity)
    return qs.toString()
  }, [range, granularity])

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['dealer', 'analytics', queryString],
    queryFn: () => api.get(`/dealers/analytics/me${queryString ? `?${queryString}` : ''}`),
    placeholderData: (prev) => prev,
  })

  const a = data?.data?.analytics

  const applyPreset = (p) => {
    setPreset(p.id)
    setRange(presetDates(p))
  }

  const updateCustomDate = (key, value) => {
    setPreset('custom')
    setRange((prev) => ({ ...prev, [key]: value }))
  }

  const clearFilters = () => {
    setPreset('all')
    setRange({ from: '', to: '' })
    setGranularity('auto')
  }

  if (isLoading && !a) return <LoadingState label="Loading dealer analytics…" />
  if (isError && !a) return <ErrorState message="Could not load dealer analytics." onRetry={refetch} />

  const offerData = Object.entries(a?.offers || {})
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({ name: titleCase(name), rawName: name, value }))

  const purchaseData = Object.entries(a?.purchases || {})
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({ name: titleCase(name), value }))

  const timeline = a?.timeline || []
  const funnel = a?.conversionFunnel || []
  const funnelMax = Math.max(1, ...funnel.map((f) => f.count || 0))
  const vehicleRows = a?.vehicleBreakdown || []
  const recentQuotations = a?.recentQuotations || []
  const totalOffers = a?.quotations?.total ?? Object.values(a?.offers || {}).reduce((s, v) => s + v, 0)
  const hasActiveFilter = Boolean(range.from || range.to || granularity !== 'auto')

  const vehicleColumns = [
    {
      key: 'name',
      header: 'Vehicle',
      render: (r) => (
        <span className="flex items-center gap-2 font-semibold text-ink">
          <CarFront className="h-4 w-4 shrink-0 text-muted" />
          <span className="truncate">{r.name}</span>
        </span>
      ),
    },
    { key: 'quotesCount', header: 'Quotations', render: (r) => <span className="font-semibold text-ink">{r.quotesCount}</span> },
    { key: 'wonCount', header: 'Won', render: (r) => <span className="font-semibold text-success">{r.wonCount}</span> },
    { key: 'winRate', header: 'Win rate', render: (r) => <Badge tone={r.winRate >= 50 ? 'success' : 'muted'}>{r.winRate}%</Badge> },
    { key: 'avgQuotedPrice', header: 'Avg. quoted price', render: (r) => (r.avgQuotedPrice != null ? formatINR(r.avgQuotedPrice, true) : '—') },
    { key: 'verifiedSalesCount', header: 'Verified sales', render: (r) => r.verifiedSalesCount },
    { key: 'salesVolume', header: 'Sales volume', render: (r) => <span className="font-bold text-ink">{formatINR(r.salesVolume || 0, true)}</span> },
  ]

  const quotationColumns = [
    {
      key: 'groupTitle',
      header: 'Group / Vehicle',
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-ink">{r.groupTitle}</p>
          <p className="truncate text-[11px] text-muted">{r.vehicleName}</p>
        </div>
      ),
    },
    { key: 'finalPrice', header: 'Final price', render: (r) => <span className="font-bold text-ink">{formatINR(r.finalPrice, true)}</span> },
    { key: 'deliveryDays', header: 'Delivery', render: (r) => (r.deliveryDays != null ? `${r.deliveryDays}d` : '—') },
    { key: 'version', header: 'Version', render: (r) => `v${(r.revisionCount || 0) + 1}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'createdAt', header: 'Submitted', render: (r) => formatDate(r.createdAt) },
  ]

  const handleExport = () => {
    exportAnalyticsCsv(a, range)
    toast.success('Analytics exported as CSV')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Dealer analytics"
        description="Live quotation performance, conversion funnel, sales trends, and billing."
        actions={(
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} /> Refresh
            </Button>
            <Button variant="accent" size="sm" onClick={handleExport} disabled={!a}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </>
        )}
      />

      {/* Verification / Opportunity alerts */}
      {a?.verificationStatus && a.verificationStatus !== 'verified' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-4">
          <AlertCircle className="h-5 w-5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink">Your dealership is {a.verificationStatus}</p>
            <p className="text-xs text-muted">Complete verification to submit quotations and populate sales analytics.</p>
          </div>
          <Button size="sm" onClick={() => navigate('/dealer/verification')}>Complete verification</Button>
        </div>
      )}

      {a?.verificationStatus === 'verified' && ((a?.opportunities?.openEligibleGroups || 0) > 0 || (a?.opportunities?.pendingPurchaseActions || 0) > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(a?.opportunities?.openEligibleGroups || 0) > 0 && (
            <button
              type="button"
              onClick={() => navigate('/dealer/groups')}
              className="flex items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-left transition hover:border-accent"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-ink"><ClipboardList className="h-4 w-4" /></span>
                <div>
                  <p className="text-xs font-bold text-ink">{a.opportunities.openEligibleGroups} locked group{a.opportunities.openEligibleGroups === 1 ? '' : 's'} awaiting your quotation</p>
                  <p className="text-[11px] text-muted">{a.opportunities.formingGroups || 0} forming group{a.opportunities.formingGroups === 1 ? '' : 's'} recruiting buyers</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-accent-dark" />
            </button>
          )}
          {(a?.opportunities?.pendingPurchaseActions || 0) > 0 && (
            <button
              type="button"
              onClick={() => navigate('/dealer/purchases')}
              className="flex items-center justify-between gap-3 rounded-2xl border border-info/30 bg-info/5 px-4 py-3 text-left transition hover:border-info"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-info/15 text-info"><ShoppingCart className="h-4 w-4" /></span>
                <div>
                  <p className="text-xs font-bold text-ink">{a.opportunities.pendingPurchaseActions} purchase{a.opportunities.pendingPurchaseActions === 1 ? '' : 's'} requiring dealer action</p>
                  <p className="text-[11px] text-muted">Confirm orders or submit transaction evidence</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-info" />
            </button>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <Card>
        <CardBody className="flex flex-wrap items-end justify-between gap-4 p-4">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
              <Calendar className="h-3.5 w-3.5" /> Date range
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                    preset === p.id ? 'bg-ink text-white' : 'border border-line bg-canvas text-muted hover:text-ink'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-muted">From</span>
              <input
                type="date"
                value={range.from}
                onChange={(e) => updateCustomDate('from', e.target.value)}
                className="h-9 rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-muted">To</span>
              <input
                type="date"
                value={range.to}
                onChange={(e) => updateCustomDate('to', e.target.value)}
                className="h-9 rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-muted">Grouping</span>
              <select
                value={granularity}
                onChange={(e) => setGranularity(e.target.value)}
                className="h-9 rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
              >
                <option value="auto">Auto ({a?.filters?.granularity || 'month'})</option>
                <option value="day">Daily</option>
                <option value="month">Monthly</option>
              </select>
            </label>
            {hasActiveFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>Clear</Button>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total quotations"
          value={totalOffers}
          icon={ChartNoAxesCombined}
          tone="info"
          sub={`${a?.quotations?.winRate ?? 0}% win rate · ${a?.offers?.active || 0} active`}
        />
        <StatCard
          label="Deals won"
          value={a?.selectedDeals || 0}
          icon={TrendingUp}
          tone="accent"
          sub={`${a?.quotations?.revisions || 0} quotation revision${a?.quotations?.revisions === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Verified sales"
          value={a?.verifiedSales || 0}
          icon={ShoppingCart}
          tone="success"
          sub={`${formatINR(a?.sales?.salesVolume || 0, true)} · ${a?.sales?.totalUnitsSold || 0} units`}
        />
        <StatCard
          label="Buyer rating"
          value={`${a?.rating?.average || 0} / 5`}
          icon={Star}
          tone="warning"
          sub={`${a?.rating?.count || 0} review${a?.rating?.count === 1 ? '' : 's'} (${a?.rating?.verifiedCount || 0} verified)`}
        />
      </div>

      {/* Commercial Performance Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg. quoted price</span>
            <BadgeDollarSign className="h-4 w-4 text-accent-dark" />
          </div>
          <p className="mt-2 text-lg font-extrabold text-ink">
            {a?.quotations?.averageFinalPrice != null ? formatINR(a.quotations.averageFinalPrice, true) : '—'}
          </p>
          {a?.quotations?.currencies?.length > 1 && (
            <p className="mt-1 text-[10px] text-muted">Withheld: multiple currencies</p>
          )}
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg. discount offered</span>
            <Tag className="h-4 w-4 text-success" />
          </div>
          <p className="mt-2 text-lg font-extrabold text-ink">
            {a?.quotations?.averageDiscount != null ? formatINR(a.quotations.averageDiscount, true) : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg. delivery lead time</span>
            <Clock className="h-4 w-4 text-info" />
          </div>
          <p className="mt-2 text-lg font-extrabold text-ink">
            {a?.quotations?.averageDeliveryDays != null ? `${a.quotations.averageDeliveryDays} days` : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg. verified sale value</span>
            <ReceiptText className="h-4 w-4 text-ink" />
          </div>
          <p className="mt-2 text-lg font-extrabold text-ink">
            {(a?.sales?.averageSaleValue || 0) > 0 ? formatINR(a.sales.averageSaleValue, true) : '—'}
          </p>
          {(a?.sales?.pipelineVolume || 0) > 0 && (
            <p className="mt-1 text-[11px] text-muted">{formatINR(a.sales.pipelineVolume, true)} in active pipeline</p>
          )}
        </Card>
      </div>

      {/* Time-Series Trends */}
      <Card>
        <CardHeader
          title="Performance over time"
          subtitle={`Grouped ${a?.filters?.granularity === 'day' ? 'daily' : 'monthly'} across the selected window`}
          action={(
            <Tabs
              value={trendTab}
              onChange={setTrendTab}
              tabs={[
                { value: 'activity', label: 'Quotations & sales' },
                { value: 'volume', label: 'Volume & fees' },
              ]}
            />
          )}
        />
        <CardBody>
          <div className="h-72">
            {timeline.length ? (
              <ResponsiveContainer width="100%" height="100%">
                {trendTab === 'activity' ? (
                  <AreaChart data={timeline} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6eaf0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="quotations" name="Quotations" stroke="#2563eb" fill="#2563eb" fillOpacity={0.14} strokeWidth={2} />
                    <Area type="monotone" dataKey="dealsWon" name="Deals won" stroke="#c8a24a" fill="#c8a24a" fillOpacity={0.2} strokeWidth={2} />
                    <Area type="monotone" dataKey="verifiedSales" name="Verified sales" stroke="#16a34a" fill="#16a34a" fillOpacity={0.18} strokeWidth={2} />
                  </AreaChart>
                ) : (
                  <BarChart data={timeline} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6eaf0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatINR(v, true)} width={76} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend />
                    <Bar dataKey="salesVolume" name="Verified sales volume" fill="#0b1220" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="feesBilled" name="Success fees billed" fill="#c8a24a" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="feesPaid" name="Fees collected" fill="#16a34a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            ) : (
              <p className="grid h-full place-items-center text-xs text-muted">No time-series activity in this date range</p>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Funnel + Quotation Status */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Quotation status" subtitle="Distribution of quotations by lifecycle outcome" />
          <CardBody>
            <div className="h-72">
              {offerData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={offerData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2} label>
                      {offerData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="grid h-full place-items-center text-xs text-muted">No quotation data</p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Conversion funnel" subtitle="From submitted quotation to verified sale" />
          <CardBody className="flex flex-col justify-center space-y-4">
            {funnel.some((f) => f.count > 0) ? (
              funnel.map((step, idx) => {
                const widthPct = Math.round((step.count / funnelMax) * 100)
                const prev = idx > 0 ? funnel[idx - 1].count : null
                const conv = prev && prev > 0 ? Math.round((step.count / prev) * 100) : null
                return (
                  <div key={step.stage} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">{step.stage}</span>
                      <span className="flex items-center gap-2 font-bold text-ink">
                        {conv !== null && <span className="text-[11px] font-medium text-muted">{conv}% of prev</span>}
                        {step.count}
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(step.count > 0 ? 4 : 0, widthPct)}%`, backgroundColor: COLORS[idx % COLORS.length] }}
                      />
                    </div>
                  </div>
                )
              })
            ) : (
              <p className="py-16 text-center text-xs text-muted">No funnel activity yet</p>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Purchase Pipeline + Rating Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Purchase pipeline" subtitle="Buyer purchases by verification stage" />
          <CardBody>
            <div className="h-72">
              {purchaseData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={purchaseData} margin={{ top: 10, right: 10, bottom: 44, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6eaf0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Purchases" fill="#c8a24a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="grid h-full place-items-center text-xs text-muted">No purchase data</p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Rating & review breakdown"
            subtitle={`${a?.rating?.pendingCount || 0} pending moderation`}
            action={<button type="button" onClick={() => navigate('/dealer/reviews')} className="text-xs font-semibold text-accent-dark hover:underline">View reviews →</button>}
          />
          <CardBody className="space-y-4">
            <div className="flex items-center gap-4 rounded-xl bg-canvas p-4">
              <div className="text-center">
                <p className="text-3xl font-extrabold text-ink">{a?.rating?.average || 0}</p>
                <p className="text-[11px] text-muted">out of 5</p>
              </div>
              <div className="flex-1 space-y-1.5">
                {(a?.rating?.distribution || []).map((d) => (
                  <div key={d.stars} className="flex items-center gap-2 text-xs">
                    <span className="w-8 font-semibold text-ink">{d.stars}★</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${d.percent}%` }} />
                    </div>
                    <span className="w-8 text-right text-[11px] text-muted">{d.count}</span>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted">
              Approved buyer reviews appear publicly on your dealership profile. Deliver timely, transparent group deals to improve your rating.
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Revenue & Success Fees */}
      <Card>
        <CardHeader
          title="Revenue & success fees"
          subtitle="Success-fee invoices raised from verified sales"
          action={<button type="button" onClick={() => navigate('/dealer/billing')} className="text-xs font-semibold text-accent-dark hover:underline">Open billing →</button>}
        />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-[11px] text-muted">Sale volume billed</p>
              <p className="mt-1 text-xl font-extrabold text-ink">{formatINR(a?.billing?.saleVolume || 0, true)}</p>
            </div>
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-[11px] text-muted">Total billed</p>
              <p className="mt-1 text-xl font-extrabold text-ink">{formatINR(a?.billing?.totalBilled || 0, true)}</p>
            </div>
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-[11px] text-muted">Collected</p>
              <p className="mt-1 text-xl font-extrabold text-success">{formatINR(a?.billing?.totalPaid || 0, true)}</p>
              <p className="mt-0.5 text-[10px] text-muted">{a?.billing?.paidCount || 0} paid</p>
            </div>
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-[11px] text-muted">Outstanding</p>
              <p className="mt-1 text-xl font-extrabold text-warning">{formatINR(a?.billing?.outstanding || 0, true)}</p>
              <p className="mt-0.5 text-[10px] text-muted">{a?.billing?.pendingCount || 0} pending</p>
            </div>
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-[11px] text-muted">Invoices</p>
              <p className="mt-1 text-xl font-extrabold text-ink">{a?.billing?.count || 0}</p>
              {(a?.billing?.cancelledCount || 0) > 0 && (
                <p className="mt-0.5 text-[10px] text-muted">{a.billing.cancelledCount} cancelled</p>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Vehicle Performance Breakdown */}
      <Card>
        <CardHeader title="Performance by vehicle" subtitle="Models with the highest quotation activity and verified sales" />
        <CardBody className="p-0">
          <DataTable
            columns={vehicleColumns}
            data={vehicleRows}
            keyField="vehicleId"
            empty={<div className="p-5"><EmptyState icon={CarFront} title="No vehicle data yet" description="Submit quotations on eligible groups to see model-level win rates and sales volume." /></div>}
          />
        </CardBody>
      </Card>

      {/* Recent Quotations */}
      <Card>
        <CardHeader
          title="Recent quotations"
          subtitle="Latest submissions in the selected window"
          action={<button type="button" onClick={() => navigate('/dealer/offers')} className="text-xs font-semibold text-accent-dark hover:underline">All quotations →</button>}
        />
        <CardBody className="p-0">
          <DataTable
            columns={quotationColumns}
            data={recentQuotations}
            onRowClick={(r) => r.groupId && navigate(`/groups/${r.groupId}/offers`)}
            empty={<div className="p-5"><EmptyState icon={ClipboardList} title="No quotations in this range" description="Try expanding your date filter or submit a quotation on an eligible group." /></div>}
          />
        </CardBody>
      </Card>
    </div>
  )
}
