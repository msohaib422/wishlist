import { AlertCircle, FileText } from 'lucide-react'
import { Modal } from '../../../components/ui/Modal'
import { StatusBadge } from '../../../components/ui/Badge'
import Button from '../../../components/ui/Button'
import { formatDate, formatDateTime, titleCase } from '../../../lib/utils'

function Field({ label, children }) {
  return (
    <div className="rounded-xl border border-line bg-canvas/50 px-3.5 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1.5 break-words text-sm font-medium text-ink">{children ?? <span className="text-muted">—</span>}</div>
    </div>
  )
}

export default function ReportDetailsModal({ open, onOpenChange, report }) {
  if (!report) return null

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Report details"
      size="md"
      dismissible={false}
      footer={<Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={report.status} /></div>
            <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight text-ink">{titleCase(report.reason)}</h2>
            <p className="mt-1 text-xs text-muted">Filed {formatDateTime(report.createdAt)}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Target">{titleCase(report.targetType)}<span className="mt-0.5 block break-all text-[11px] font-normal text-muted">{String(report.targetId)}</span></Field>
          <Field label="Reporter">{report.reporter?.name || 'Unknown'}{report.reporter?.email ? <span className="mt-0.5 block text-[11px] font-normal text-muted">{report.reporter.email}</span> : null}</Field>
          <Field label="Status">{titleCase(report.status)}</Field>
          <Field label="Resolved at">{formatDate(report.resolvedAt)}</Field>
        </div>

        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><FileText className="h-4 w-4 text-accent-dark" /> Report details</h3>
          <p className="whitespace-pre-wrap rounded-xl border border-line bg-canvas/50 px-3.5 py-3 text-sm leading-relaxed text-ink-soft">{report.description}</p>
        </div>

        {report.resolution && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-canvas/60 px-3.5 py-3 text-xs text-ink-soft">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent-dark" />
            <div><p className="font-semibold text-ink">Resolution note</p><p className="mt-0.5 whitespace-pre-wrap">{report.resolution}</p></div>
          </div>
        )}
      </div>
    </Modal>
  )
}
