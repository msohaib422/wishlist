import { PageHeader } from '../../components/ui/Misc'
import BillingLedgerPanel from '../../components/finance/BillingLedgerPanel'

export default function BuyerBillingPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="My Billing & Receipts"
        description="Track your individual purchase invoices, advance and remaining payments, verified receipts, and financial statements."
      />
      <BillingLedgerPanel role="buyer" />
    </div>
  )
}
