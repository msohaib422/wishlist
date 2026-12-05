import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck, AlertTriangle, XCircle, CarFront, Building2, UserRound, FileCheck2 } from 'lucide-react'
import api from '../../lib/api'
import Logo from '../../components/Logo'
import { Badge } from '../../components/ui/Badge'
import { LoadingState } from '../../components/ui/States'
import { formatDateTime } from '../../lib/utils'

const STATUS_CFG = {
  valid: {
    icon: ShieldCheck,
    tone: 'success',
    bg: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    title: 'Authentic & Active Agreement',
  },
  revised: {
    icon: AlertTriangle,
    tone: 'warning',
    bg: 'border-amber-200 bg-amber-50 text-amber-900',
    title: 'Superseded / Revised Agreement',
  },
  invalid: {
    icon: XCircle,
    tone: 'danger',
    bg: 'border-rose-200 bg-rose-50 text-rose-900',
    title: 'Invalid or Cancelled Agreement',
  },
}

export default function VerifyAgreementPage() {
  const { token } = useParams()
  const { data, isLoading, isError } = useQuery({
    queryKey: ['verify-agreement', token],
    queryFn: () => api.get(`/public/verify-agreement/${token}`),
    enabled: Boolean(token),
  })

  const res = data?.data || {}
  const statusKey = res.verificationStatus || (isError ? 'invalid' : 'invalid')
  const cfg = STATUS_CFG[statusKey] || STATUS_CFG.invalid
  const Icon = cfg.icon

  return (
    <div className="min-h-screen bg-canvas px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-between">
          <Logo to="/" />
          <Link to="/" className="text-xs font-semibold text-muted hover:text-ink">Return to Wishlist</Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
          <div className="border-b border-line bg-ink px-6 py-5 text-white">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent">Wishlist Transaction Verification</p>
            <h1 className="mt-1 text-lg font-bold">Vehicle Purchase &amp; Handover Agreement</h1>
          </div>

          {isLoading ? (
            <div className="p-8"><LoadingState label="Verifying agreement authenticity…" /></div>
          ) : (
            <div className="space-y-5 p-6">
              <div className={`flex items-start gap-3 rounded-xl border p-4 ${cfg.bg}`}>
                <Icon className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold">{cfg.title}</h2>
                    <Badge tone={cfg.tone}>{statusKey}</Badge>
                  </div>
                  <p className="mt-1 text-xs opacity-90">{res.message || 'Unable to verify this QR reference.'}</p>
                </div>
              </div>

              {res.document && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <FileCheck2 className="h-3.5 w-3.5" /> Document Reference
                      </p>
                      <p className="mt-1 font-mono text-xs font-bold text-ink">{res.document.documentId}</p>
                      <p className="mt-0.5 text-[11px] text-muted">Version {res.document.version} · {formatDateTime(res.document.generatedAt)}</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas/50 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Transaction Reference</p>
                      <p className="mt-1 font-mono text-xs font-bold text-ink">{res.transaction?.purchaseReferenceId}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Purchase: {res.transaction?.purchaseStatus?.replace(/_/g, ' ')} · Delivery: {res.transaction?.deliveryStatus?.replace(/_/g, ' ')}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-line p-3.5">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <UserRound className="h-3.5 w-3.5" /> Buyer
                      </p>
                      <p className="mt-1 text-xs font-bold text-ink">{res.parties?.buyerName}</p>
                    </div>
                    <div className="rounded-xl border border-line p-3.5">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <Building2 className="h-3.5 w-3.5" /> Dealership
                      </p>
                      <p className="mt-1 text-xs font-bold text-ink">{res.parties?.dealerBusinessName}</p>
                      {res.parties?.dealerCity && <p className="text-[11px] text-muted">{res.parties.dealerCity}</p>}
                    </div>
                    <div className="rounded-xl border border-line p-3.5">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <CarFront className="h-3.5 w-3.5" /> Vehicle
                      </p>
                      <p className="mt-1 text-xs font-bold text-ink">
                        {[res.vehicle?.manufacturer, res.vehicle?.model, res.vehicle?.variant].filter(Boolean).join(' ')}
                      </p>
                      <p className="text-[11px] text-muted">
                        {[res.vehicle?.year, res.vehicle?.color].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                </>
              )}

              <p className="rounded-lg bg-canvas p-3 text-[11px] text-muted">
                Privacy notice: Sensitive buyer details (CNIC, contact information, payment evidence, and bank details) are protected and never exposed on public verification pages.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
