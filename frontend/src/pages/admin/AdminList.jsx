import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import DataTable from '../../components/ui/DataTable'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { Select } from '../../components/ui/Input'

export default function AdminList({
  eyebrow, title, description, queryKey, endpoint, columns = [], filters = [],
  searchPlaceholder, actions, rowActions, rowActionsClassName = '', onRowClick, emptyTitle, extraParams = {}, resetPageToken,
}) {
  const [page, setPage] = useState(1)
  const [params, setParams] = useState({})
  const [search, setSearch] = useState('')
  useEffect(() => { if (resetPageToken !== undefined) setPage(1) }, [resetPageToken])
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [queryKey, page, params, search],
    queryFn: () => {
      const qs = new URLSearchParams({ page, limit: 10, ...extraParams, ...params, ...(search ? { search } : {}) })
      return api.get(`${endpoint}?${qs}`)
    },
  })

  let finalColumns = columns
  if (rowActions) finalColumns = [...columns, { key: 'actions', header: 'Actions', render: (row) => rowActions(row), className: rowActionsClassName }]

  return (
    <div>
      <PageHeader eyebrow={eyebrow} title={title} description={description} actions={actions} />
      {(filters.length > 0 || searchPlaceholder) && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          {searchPlaceholder && (
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder={searchPlaceholder} className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-xs outline-none focus:border-accent" />
            </div>
          )}
          {filters.map((f) => (
            <Select key={f.key} value={params[f.key] || ''} onChange={(e) => { setParams((p) => ({ ...p, [f.key]: e.target.value })); setPage(1) }} className="w-40">
              <option value="">{f.label}</option>
              {f.options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
            </Select>
          ))}
        </div>
      )}
      {isError ? <ErrorState onRetry={refetch} /> : (data?.data?.length || 0) > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <DataTable columns={finalColumns} data={data.data} loading={isLoading} onRowClick={onRowClick} />
          <Pagination meta={data.meta} onPage={setPage} />
        </div>
      ) : isLoading ? (
        <div className="rounded-2xl border border-line bg-surface p-6"><DataTable columns={finalColumns} data={[]} loading /></div>
      ) : (
        <EmptyState title={emptyTitle || `No ${title.toLowerCase()} found`} description="Try adjusting your filters." />
      )}
    </div>
  )
}
