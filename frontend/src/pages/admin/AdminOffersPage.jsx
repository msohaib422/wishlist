import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import AdminList from './AdminList'
import { StatusBadge } from '../../components/ui/Badge'
import { formatINR, formatDate } from '../../lib/utils'

const STATUSES = ['active', 'expired', 'withdrawn', 'selected', 'not_selected']

export default function AdminOffersPage() {
  const navigate = useNavigate()
  const columns = [
    { key: 'group', header: 'Group', render: (r) => <div><p className="text-xs font-bold text-ink">{r.group?.title || '—'}</p><p className="text-[11px] text-muted">{String(r.group?._id || r._id).slice(-8).toUpperCase()}</p></div> },
    { key: 'dealer', header: 'Dealer', render: (r) => <div><p className="text-xs font-bold text-ink">{r.dealer?.businessName || 'Dealer'}</p><p className="text-[11px] text-muted">{r.dealer?.verificationStatus}</p></div> },
    { key: 'price', header: 'Final price', render: (r) => <span className="font-bold text-ink">{formatINR(r.finalPrice, true)}</span> },
    { key: 'delivery', header: 'Delivery', render: (r) => `${r.deliveryDays} days` },
    { key: 'version', header: 'Version', render: (r) => `v${(r.revisionCount || 0) + 1}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Submitted', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <AdminList eyebrow="Oversight" title="Quotation monitoring" description="Every quotation and revision is recorded. Review pricing and dealer activity."
      queryKey="admin-offers" endpoint="/admin/offers"
      filters={[{ key: 'status', label: 'All statuses', options: STATUSES }]}
      columns={columns} onRowClick={(r) => r.group && navigate(`/groups/${r.group._id}/offers`)} />
  )
}
