import { cn } from '../../lib/utils'

export function Card({ className, children, ...props }) {
  return (
    <div className={cn('rounded-2xl border border-line bg-surface', className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4', className)}>
      <div>
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardBody({ className, children }) {
  return <div className={cn('p-5', className)}>{children}</div>
}

export function StatCard({ label, value, icon: Icon, tone = 'ink', sub, className }) {
  const tones = {
    ink: 'bg-ink/5 text-ink',
    accent: 'bg-accent/15 text-accent-dark',
    success: 'bg-success/10 text-success',
    info: 'bg-info/10 text-info',
    danger: 'bg-danger/10 text-danger',
    warning: 'bg-warning/10 text-warning',
  }
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="mt-2 truncate text-2xl font-extrabold tracking-tight text-ink">{value}</p>
          {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
        </div>
        {Icon && <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones[tone])}><Icon className="h-5 w-5" /></span>}
      </div>
    </Card>
  )
}
