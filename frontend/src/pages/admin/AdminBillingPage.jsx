import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { PageHeader, Tabs } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { formatINR, formatDate } from '../../lib/utils'
import BillingLedgerPanel from '../../components/finance/BillingLedgerPanel'

const STATUSES = ['pending', 'paid', 'cancelled']

export default function AdminBillingPage() {
  const [tab, setTab] = useState('customer')
  const queryClient = useQueryClient()
  const markPaid = useMutation({
    mutationFn: (id) => api.patch(`/admin/billing/${id}`, { status: 'paid' }),
    onSuccess: () => { toast.success('Invoice marked as paid'); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update'),
  })
  const columns = [
    { key: 'invoice', header: 'Invoice', render: (r) => <span className="text-xs font-bold text-ink">{r.invoiceNumber}</span> },
    { key: 'dealer', header: 'Dealer', render: (r) => r.dealer?.businessName || '—' },
    { key: 'group', header: 'Group', render: (r) => r.group?.title || '—' },
    { key: 'sale', header: 'Sale', render: (r) => formatINR(r.saleAmount, true) },
    { key: 'fee', header: 'Fee', render: (r) => <span className="font-bold text-accent-dark">{formatINR(r.successFee, true)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Billed', render: (r) => formatDate(r.billedAt) },
  ]
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Revenue & Financial Ledger"
        title="Billing management"
        description="Monitor all buyer invoices, advance and remaining payments, receipts, financial statements, and dealer success-fee billing."
      />
      <Tabs
        tabs={[
          { value: 'customer', label: 'Customer Billing & Payments' },
          { value: 'platform', label: 'Dealer Success-Fee Billing' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'customer' ? (
        <BillingLedgerPanel role="admin" />
      ) : (
        <AdminList eyebrow="Revenue" title="Dealer billing" description="Success-fee invoices are generated only for verified sales. Buyers are never charged a platform fee."
          queryKey="admin-billing" endpoint="/admin/billing"
          filters={[{ key: 'status', label: 'All statuses', options: STATUSES }]}
          columns={columns} rowActions={(r) => r.status === 'pending' ? (
            <button onClick={() => markPaid.mutate(r._id)} className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Mark paid</button>
          ) : null} />
      )}
    </div>
  )
}
