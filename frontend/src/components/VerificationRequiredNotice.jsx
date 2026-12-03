import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CircleAlert, ArrowRight } from 'lucide-react'
import api from '../lib/api'
import { StatusBadge } from './ui/Badge'

/** Shown on restricted dealer pages; the backend remains the real enforcement point. */
export default function VerificationRequiredNotice() {
  const { data } = useQuery({
    queryKey: ['dealer', 'verification', 'status'],
    queryFn: () => api.get('/dealers/verification'),
    staleTime: 30000,
  })
  const status = data?.data?.verification?.status || 'not_started'
  if (status === 'verified') return null

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-4">
      <CircleAlert className="h-5 w-5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">Verification required for this activity</p>
        <p className="mt-1 text-xs text-muted">
          Your dealership status is currently <StatusBadge status={status} /> — quotations, restricted group workflows and purchase confirmations unlock automatically after administrator approval.
        </p>
      </div>
      <Link to="/dealer/verification" className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-soft">
        Complete verification <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  )
}
