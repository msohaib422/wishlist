import { useQuery } from '@tanstack/react-query'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { ChartNoAxesCombined, TrendingUp, Star } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { StatCard, Card, CardHeader, CardBody } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import { formatINR } from '../../lib/utils'

const COLORS = ['#c8a24a', '#0b1220', '#16a34a', '#2563eb', '#d97706', '#94a3b8']

export default function DealerAnalyticsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['dealer', 'analytics'], queryFn: () => api.get('/dealers/analytics/me') })
  const a = data?.data?.analytics
  if (isLoading) return <LoadingState />

  const offerData = Object.entries(a?.offers || {}).map(([name, value]) => ({ name, value }))
  const purchaseData = Object.entries(a?.purchases || {}).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }))

  return (
    <div>
      <PageHeader eyebrow="Insights" title="Dealer analytics" description="A live view of your quotation performance and sales." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total quotations" value={Object.values(a?.offers || {}).reduce((s, v) => s + v, 0)} icon={ChartNoAxesCombined} tone="info" />
        <StatCard label="Deals won" value={a?.selectedDeals || 0} icon={TrendingUp} tone="accent" />
        <StatCard label="Verified sales" value={a?.verifiedSales || 0} icon={ChartNoAxesCombined} tone="success" />
        <StatCard label="Buyer rating" value={`${a?.rating?.average || 0} / 5`} icon={Star} tone="warning" sub={`${a?.rating?.count || 0} reviews`} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Quotation funnel" subtitle="Offers by status" />
          <CardBody>
            <div className="h-72">
              {offerData.length ? <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={offerData} dataKey="value" nameKey="name" outerRadius={90} label>{offerData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart>
              </ResponsiveContainer> : <p className="grid h-full place-items-center text-xs text-muted">No quotation data</p>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Purchase pipeline" subtitle="Purchases by status" />
          <CardBody>
            <div className="h-72">
              {purchaseData.length ? <ResponsiveContainer width="100%" height="100%">
                <BarChart data={purchaseData} margin={{ top: 10, right: 10, bottom: 40, left: 0 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} /><Tooltip />
                  <Bar dataKey="value" fill="#c8a24a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer> : <p className="grid h-full place-items-center text-xs text-muted">No purchase data</p>}
            </div>
          </CardBody>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader title="Revenue" subtitle="Success fees from verified sales" />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-canvas p-4"><p className="text-[11px] text-muted">Total billed</p><p className="mt-1 text-xl font-extrabold text-ink">{formatINR(a?.billing?.totalBilled || 0, true)}</p></div>
            <div className="rounded-xl bg-canvas p-4"><p className="text-[11px] text-muted">Collected</p><p className="mt-1 text-xl font-extrabold text-success">{formatINR(a?.billing?.totalPaid || 0, true)}</p></div>
            <div className="rounded-xl bg-canvas p-4"><p className="text-[11px] text-muted">Invoices</p><p className="mt-1 text-xl font-extrabold text-ink">{a?.billing?.count || 0}</p></div>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
