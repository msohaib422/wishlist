import { Badge } from '../../../components/ui/Badge'
import { cn, statusTone, titleCase } from '../../../lib/utils'

/**
 * Single rendering point for group lifecycle status.
 * Canonical keys + labels come from the backend `/admin/groups/statuses`
 * (sourced from Group.GROUP_STATUS); nothing here redefines statuses.
 */
export function groupStatusLabel(status, statuses) {
  const found = (statuses || []).find((s) => (s.key || s.value) === status)
  return found?.label || titleCase(status || '')
}

export function groupStatusTone(status, statuses) {
  const found = (statuses || []).find((s) => (s.key || s.value) === status)
  return found?.tone || statusTone[status] || 'muted'
}

export default function GroupStatusBadge({ status, statuses, className }) {
  return (
    <Badge tone={groupStatusTone(status, statuses)} className={cn("max-w-full overflow-hidden", className)}>
      <span className="truncate">{groupStatusLabel(status, statuses)}</span>
    </Badge>
  )
}
