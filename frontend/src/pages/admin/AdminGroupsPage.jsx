import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, X, UsersRound, Filter } from 'lucide-react'
import api from '../../lib/api'
import { PageHeader, Pagination } from '../../components/ui/Misc'
import { Select } from '../../components/ui/Input'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { useDebouncedValue } from '../../lib/hooks'

import GroupsTable from './groups/GroupsTable'
import GroupsSkeleton from './groups/GroupsSkeleton'
import GroupDetailsModal from './groups/GroupDetailsModal'
import GroupEditModal from './groups/GroupEditModal'
import GroupDeleteDialog from './groups/GroupDeleteDialog'
import GroupForceCancelDialog from './groups/GroupForceCancelDialog'

const PAGE_SIZE = 10

export default function AdminGroupsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [status, setStatus] = useState('')
  const search = useDebouncedValue(searchInput, 350)

  const [viewingId, setViewingId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [cancelling, setCancelling] = useState(null)

  // reset to first page whenever search or status changes
  useEffect(() => { setPage(1) }, [search, status])

  /* canonical statuses — single source from backend */
  const statusesQuery = useQuery({
    queryKey: ['admin-group-statuses'],
    queryFn: () => api.get('/admin/groups/statuses'),
    staleTime: 5 * 60 * 1000,
  })
  const statuses = statusesQuery.data?.data?.statuses || []
  // canonical statuses only (no synthetic filter aliases); used for dropdown + badges
  const statusFilters = statuses

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-groups', page, search, status],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
      if (search) qs.set('search', search)
      if (status) qs.set('status', status)
      return api.get(`/admin/groups?${qs}`)
    },
    placeholderData: (prev) => prev,
  })

  const groups = data?.data || []
  const meta = data?.meta || null

  // need full group for edit/delete (associated records + editable flags) — fetch on demand
  const loadGroupForAction = async (g, open) => {
    try {
      const res = await api.get(`/admin/groups/${g._id}`)
      open(res?.data?.group ? { ...g, ...res.data.group, associatedRecords: res.data.group.associatedRecords, editable: res.data.group.editable, activeMemberCount: res.data.activeMemberCount ?? res.data.group.activeMemberCount } : g)
    } catch {
      open(g)
    }
  }

  const openEdit = (g) => loadGroupForAction(g, setEditing)
  const openDelete = (g) => loadGroupForAction(g, setDeleting)
  const openCancel = (g) => setCancelling(g)

  const clearSearch = () => setSearchInput('')

  const activeFilters = Boolean(search || status)

  return (
    <div>
      <PageHeader
        eyebrow="Marketplace"
        title="Group management"
        description="Browse every buying group, verify real membership, inspect full history, edit permitted details, safely archive, or force-cancel groups that violate policy."
      />

      {/* toolbar: search + status filter beside each other */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-stretch">
        <div className="relative w-full flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search groups..."
            aria-label="Search groups"
            className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-10 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
          {searchInput && (
            <button type="button" onClick={clearSearch} aria-label="Clear search" className="absolute right-2.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-canvas hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="relative w-full sm:w-56">
          <Filter className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className="h-11 pl-10 text-sm">
            <option value="">All Statuses</option>
            {statusFilters.map((s) => <option key={s.key ?? s.value} value={s.value ?? s.key}>{s.label}</option>)}
          </Select>
        </div>
        {activeFilters && (
          <button type="button" onClick={() => { clearSearch(); setStatus('') }} className="h-11 shrink-0 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-muted transition hover:border-ink/30 hover:text-ink">
            Reset
          </button>
        )}
      </div>

      {/* summary line */}
      {meta && !isLoading && (
        <div className="mb-3 flex items-center gap-2 text-xs text-muted">
          <UsersRound className="h-3.5 w-3.5" />
          <span><span className="font-semibold text-ink">{meta.total}</span> group{meta.total === 1 ? '' : 's'}{activeFilters ? ' matching your filters' : ''}</span>
          {isFetching && <span className="text-muted/70">· updating…</span>}
        </div>
      )}

      {isError ? (
        <ErrorState message={error?.response?.data?.message || 'Could not load groups.'} onRetry={refetch} />
      ) : isLoading ? (
        <GroupsSkeleton rows={6} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={activeFilters ? 'No groups match your search' : 'No groups yet'}
          description={activeFilters ? 'Try a different search term or clear your filters.' : 'Buying groups created on the marketplace will appear here.'}
          action={activeFilters ? (
            <button onClick={() => { clearSearch(); setStatus('') }} className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white transition hover:bg-ink-soft">Clear search & filters</button>
          ) : null}
        />
      ) : (
        <div className={isFetching ? 'opacity-70 transition-opacity' : ''}>
          <GroupsTable
            groups={groups}
            statuses={statuses}
            onView={(g) => setViewingId(g._id)}
            onEdit={openEdit}
            onDelete={openDelete}
            onForceCancel={openCancel}
          />
          <div className="rounded-b-2xl border-t border-line">
            <Pagination meta={meta} onPage={setPage} />
          </div>
        </div>
      )}

      {/* dialogs */}
      <GroupDetailsModal
        open={Boolean(viewingId)}
        onOpenChange={(v) => !v && setViewingId(null)}
        groupId={viewingId}
        statuses={statuses}
        onEdit={openEdit}
        onForceCancel={(g) => setCancelling(g)}
        onDelete={openDelete}
      />

      <GroupEditModal
        open={Boolean(editing)}
        onOpenChange={(v) => !v && setEditing(null)}
        group={editing}
        activeMemberCount={editing?.activeMemberCount ?? editing?.memberCount ?? 0}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ['admin-groups'] })}
      />

      <GroupDeleteDialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} group={deleting} />

      <GroupForceCancelDialog open={Boolean(cancelling)} onOpenChange={(v) => !v && setCancelling(null)} group={cancelling} />
    </div>
  )
}
