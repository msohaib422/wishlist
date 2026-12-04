import { cn } from '../../../lib/utils'

/**
 * Local replacement for the generic DataTable: its mobile layout wraps every
 * row in a <button>, which produces invalid nested <button> markup when a row
 * contains the contextual actions menu. This keeps the same visual language
 * without nesting interactive elements.
 */
export default function QuotationTable({ columns, data, onRowClick, empty }) {
  if (!data.length) return empty

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-canvas/70">
              {columns.map((col) => (
                <th key={col.key} className={cn('px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-muted', col.className)}>{col.header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.map((row) => (
              <tr key={row._id} onClick={() => onRowClick?.(row)} className="cursor-pointer transition hover:bg-canvas/60">
                {columns.map((col) => (
                  <td key={col.key} className={cn('px-4 py-3 align-middle text-ink-soft', col.className)}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {data.map((row) => (
          <div
            key={row._id}
            role="button"
            tabIndex={0}
            onClick={() => onRowClick?.(row)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick?.(row) } }}
            className="block w-full cursor-pointer rounded-xl border border-line bg-surface p-4 text-left transition hover:border-ink/20"
          >
            {columns.map((col) => (
              <div key={col.key} className="flex items-start justify-between gap-3 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{col.header}</span>
                <span className="text-right text-xs text-ink" onClick={col.key === 'actions' ? (e) => e.stopPropagation() : undefined}>
                  {col.render ? col.render(row) : row[col.key]}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
