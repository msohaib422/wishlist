import { cn } from '../../lib/utils'
import { SkeletonTable } from './States'

export default function DataTable({ columns = [], data = [], loading, keyField = '_id', empty, onRowClick }) {
  if (loading) return <SkeletonTable rows={Math.min(8, columns.length + 2)} />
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
              <tr key={row[keyField]} onClick={() => onRowClick?.(row)} className={cn('transition hover:bg-canvas/60', onRowClick && 'cursor-pointer')}>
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
          <button
            key={row[keyField]}
            onClick={() => onRowClick?.(row)}
            className="block w-full rounded-xl border border-line bg-surface p-4 text-left"
          >
            {columns.map((col) => (
              <div key={col.key} className="flex items-start justify-between gap-3 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{col.header}</span>
                <span className="text-right text-xs text-ink">{col.render ? col.render(row) : row[col.key]}</span>
              </div>
            ))}
          </button>
        ))}
      </div>
    </>
  )
}
