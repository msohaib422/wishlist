import { forwardRef } from 'react'
import { cn, getFieldErrors } from '../../lib/utils'

export const fieldClass =
  'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60'

export const Input = forwardRef(function Input({ label, hint, error, icon: Icon, className, ...props }, ref) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-semibold text-ink-soft">{label}</span>}
      <span className="relative block">
        {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />}
        <input ref={ref} className={cn(fieldClass, Icon && 'pl-10', error && 'border-danger focus:border-danger focus:ring-danger/20', className)} {...props} />
      </span>
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
      {!error && hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
})

export const Textarea = forwardRef(function Textarea({ label, error, hint, className, rows = 4, ...props }, ref) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-semibold text-ink-soft">{label}</span>}
      <textarea ref={ref} rows={rows} className={cn(fieldClass, error && 'border-danger', className)} {...props} />
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
      {!error && hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
})

export const Select = forwardRef(function Select({ label, error, hint, className, children, ...props }, ref) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-semibold text-ink-soft">{label}</span>}
      <select ref={ref} className={cn(fieldClass, 'appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%2364748b\' stroke-width=\'2\'%3E%3Cpath d=\'m6 9 6 6 6-6\'/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_0.85rem_center] bg-no-repeat pr-10', error && 'border-danger', className)} {...props}>
        {children}
      </select>
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
      {!error && hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
})

export function FieldError({ error, name }) {
  const errors = getFieldErrors(error)
  const found = errors.find((e) => e.field === name)
  return found ? <span className="mt-1 block text-xs text-danger">{found.messages[0]}</span> : null
}
