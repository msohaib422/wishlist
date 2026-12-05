import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ReceiptText, CircleDollarSign, CheckCircle2, Clock } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader, Pagination, Tabs } from '../../components/ui/Misc'
import { StatCard } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { formatINR, formatDate } from '../../lib/utils'
import BillingLedgerPanel from '../../components/finance/BillingLedgerPanel'

export default function DealerBillingPage() {
  const [tab, setTab] = useState('customer')
  const [page, setPage] = useState(1)
  const { data, isError, refetch } = useQuery({ queryKey: ['billing', 'dealer', page], queryFn: () => api.get(`/billing?page=${page}&limit=10`) })
  const s = data?.meta?.stats || {}
  const columns = [
    { key: 'invoice', header: 'Invoice', render: (r) => <span className="font-bold text-ink">{r.invoiceNumber}</span> },
    { key: 'group', header: 'Group', render: (r) => r.group?.title || '—' },
    { key: 'sale', header: 'Sale amount', render: (r) => formatINR(r.saleAmount, true) },
    { key: 'fee', header: 'Success fee', render: (r) => <span className="font-bold text-accent-dark">{formatINR(r.successFee, true)}</span> },
    { key: 'date', header: 'Billed', render: (r) => formatDate(r.billedAt) },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ]
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Finance" title="Billing & invoices" description="Manage buyer advance/remaining payments, receipts, financial statements, and platform success-fee invoices." />
      <Tabs
        tabs={[
          { value: 'customer', label: 'Customer Billing & Receipts' },
          { value: 'platform', label: 'Platform Success Fees' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'customer' ? (
        <BillingLedgerPanel role="dealer" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total billed" value={formatINR(s.totalBilled || 0, true)} icon={ReceiptText} tone="accent" />
            <StatCard label="Paid" value={formatINR(s.totalPaid || 0, true)} icon={CheckCircle2} tone="success" />
            <StatCard label="Outstanding" value={formatINR(s.outstanding || 0, true)} icon={Clock} tone="warning" />
            <StatCard label="Invoices" value={s.count || 0} icon={CircleDollarSign} tone="ink" />
          </div>
          {isError ? <ErrorState onRetry={refetch} /> : (data?.data?.length || 0) > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <DataTable columns={columns} data={data.data} />
              <Pagination meta={data.meta} onPage={setPage} />
            </div>
          ) : <EmptyState icon={ReceiptText} title="No invoices yet" description="Invoices appear here after an admin verifies one of your sales." />}
        </>
      )}
    </div>
  )
}
