import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, Building2, CarFront, UsersRound, ShoppingCart, Flag, Star, RefreshCw, CircleDollarSign } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { StatCard, Card, CardHeader, CardBody } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import { formatINR } from '../../lib/utils'

const COLORS = ['#c8a24a', '#0b1220', '#16a34a', '#2563eb', '#d97706', '#94a3b8']

export default function AdminDashboard() {
  const queryClient = useQueryClient()
  const [running, setRunning] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api.get('/admin/overview'), refetchInterval: 20000 })
  const o = data?.data?.overview

  const lifecycle = useMutation({
    mutationFn: () => api.post('/admin/lifecycle'),
    onSuccess: (res) => {
      const changed = (res.data.results || []).filter((r) => r.result !== 'noop' && r.result !== 'pending')
      toast.success(`Lifecycle check complete · ${changed.length} transition${changed.length === 1 ? '' : 's'}`)
      queryClient.invalidateQueries()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Lifecycle check failed'),
    onSettled: () => setRunning(false),
  })

  if (isLoading) return <LoadingState />

  const groups = Object.entries(o?.groups || {}).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }))
  const dealers = Object.entries(o?.dealers || {}).map(([name, value]) => ({ name, value }))

  return (
    <div>
      <PageHeader eyebrow="Control centre" title="Platform overview" description="Live metrics from the database. No cached or invented numbers."
        actions={<Button variant="outline" loading={running} onClick={() => { setRunning(true); lifecycle.mutate() }}><RefreshCw className="h-4 w-4" /> Run lifecycle check</Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Buyers" value={o?.users?.buyer || 0} icon={Users} tone="info" sub={`${o?.users?.dealer || 0} dealers · ${o?.users?.admin || 0} admins`} />
        <StatCard label="Active groups" value={(o?.groups?.forming || 0) + (o?.groups?.locked || 0) + (o?.groups?.voting || 0)} icon={UsersRound} tone="accent" sub={`${o?.groups?.completed || 0} completed`} />
        <StatCard label="Verified sales" value={o?.totals?.verifiedSales || 0} icon={ShoppingCart} tone="success" sub={`${o?.purchases?.under_verification || 0} awaiting review`} />
        <StatCard label="Revenue billed" value={formatINR(o?.revenue?.totalBilled || 0, true)} icon={CircleDollarSign} tone="warning" sub={`${formatINR(o?.revenue?.totalCollected || 0, true)} collected`} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Vehicles" value={o?.totals?.vehicles || 0} icon={CarFront} />
        <StatCard label="Dealers pending" value={o?.dealers?.pending || 0} icon={Building2} tone="warning" />
        <StatCard label="Open reports" value={o?.totals?.openReports || 0} icon={Flag} tone="danger" />
        <StatCard label="Reviews to moderate" value={o?.totals?.pendingReviews || 0} icon={Star} tone="info" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Groups by status" subtitle="Distribution of live and closed groups" />
          <CardBody>
            <div className="h-72">
              {groups.length ? <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={groups} dataKey="value" nameKey="name" outerRadius={90} label>{groups.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart>
              </ResponsiveContainer> : <p className="grid h-full place-items-center text-xs text-muted">No groups</p>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Dealer verification" subtitle="Verification pipeline" />
          <CardBody>
            <div className="h-72">
              {dealers.length ? <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={dealers} dataKey="value" nameKey="name" outerRadius={90} label>{dealers.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart>
              </ResponsiveContainer> : <p className="grid h-full place-items-center text-xs text-muted">No dealers</p>}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
