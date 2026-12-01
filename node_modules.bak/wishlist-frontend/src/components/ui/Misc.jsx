import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

export function Pagination({ meta, onPage }) {
  if (!meta || meta.total <= meta.limit) return null
  const pages = []
  const start = Math.max(1, meta.page - 2)
  const end = Math.min(meta.totalPages, meta.page + 2)
  for (let i = start; i <= end; i++) pages.push(i)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
      <p className="text-xs text-muted">
        Showing <span className="font-semibold text-ink">{(meta.page - 1) * meta.limit + 1}</span>–
        <span className="font-semibold text-ink">{Math.min(meta.page * meta.limit, meta.total)}</span> of{' '}
        <span className="font-semibold text-ink">{meta.total}</span>
      </p>
      <div className="flex items-center gap-1">
        <button disabled={!meta.hasPrev} onClick={() => onPage(meta.page - 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-line transition hover:bg-canvas disabled:opacity-40">
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pages.map((p) => (
          <button key={p} onClick={() => onPage(p)} className={cn('h-9 min-w-9 rounded-lg px-2 text-xs font-semibold transition', p === meta.page ? 'bg-ink text-white' : 'border border-line hover:bg-canvas')}>
            {p}
          </button>
        ))}
        <button disabled={!meta.hasNext} onClick={() => onPage(meta.page + 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-line transition hover:bg-canvas disabled:opacity-40">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cn('no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-canvas p-1', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition',
            value === tab.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="ml-1.5 text-[10px] text-muted">({tab.count})</span>}
        </button>
      ))}
    </div>
  )
}

export function Progress({ value = 0, tone = 'accent', className, label }) {
  const tones = { accent: 'bg-accent', success: 'bg-success', info: 'bg-info' }
  return (
    <div className={className}>
      {(label || typeof value === 'number') && (
        <div className="mb-1.5 flex justify-between text-[11px] font-medium text-muted">
          <span>{label}</span><span>{Math.round(value)}%</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-ink/5">
        <div className={cn('h-full rounded-full transition-all duration-500', tones[tone])} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
    </div>
  )
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-accent-dark">{eyebrow}</p>}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink md:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function SectionTitle({ title, action }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
      {action}
    </div>
  )
}
