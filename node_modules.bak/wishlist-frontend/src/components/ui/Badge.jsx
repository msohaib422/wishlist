import { cn, statusTone, titleCase } from '../../lib/utils'

const tones = {
  ink: 'bg-ink/5 text-ink-soft',
  muted: 'bg-slate-100 text-slate-600',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10',
  danger: 'bg-red-50 text-red-700 ring-red-600/10',
  warning: 'bg-amber-50 text-amber-700 ring-amber-600/10',
  info: 'bg-blue-50 text-blue-700 ring-blue-600/10',
  accent: 'bg-accent/15 text-accent-dark',
}

export function Badge({ tone = 'muted', children, className }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ring-transparent', tones[tone] || tones.muted, className)}>
      {children}
    </span>
  )
}

export function StatusBadge({ status, className }) {
  return <Badge tone={statusTone[status] || 'muted'} className={className}>{titleCase(status)}</Badge>
}
