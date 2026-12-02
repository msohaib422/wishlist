import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import api from '../lib/api'
import { PageHeader, Pagination, Tabs } from '../components/ui/Misc'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import Button from '../components/ui/Button'
import { formatDateTime, cn } from '../lib/utils'

export default function NotificationsPage() {
  const [tab, setTab] = useState('all')
  const [page, setPage] = useState(1)
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications', 'list', tab, page],
    queryFn: () => api.get(`/notifications?page=${page}&limit=15${tab === 'unread' ? '&unread=true' : ''}`),
  })

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['notifications'] })
  const markOne = useMutation({ mutationFn: (id) => api.post(`/notifications/${id}/read`), onSuccess: invalidate })
  const markAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => { invalidate(); toast.success('All marked as read') } })
  const remove = useMutation({ mutationFn: (id) => api.delete(`/notifications/${id}`), onSuccess: invalidate })

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Inbox" title="Notifications" description="Persistent updates from your groups, offers and purchases."
        actions={<Button variant="outline" onClick={() => markAll.mutate()}><CheckCheck className="h-4 w-4" /> Mark all read</Button>} />
      <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1) }} tabs={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: data?.meta?.unreadCount }]} className="mb-5 max-w-xs" />

      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? <LoadingState /> : data?.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          {data.data.map((n) => (
            <div key={n._id} className={cn('group flex gap-3 border-b border-line px-5 py-4 last:border-0 transition', !n.read && 'bg-accent/5')}>
              <span className={cn('mt-2 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-line' : 'bg-accent')} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-ink">{n.title}</p>
                    <span className={cn('rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide', n.read ? 'bg-canvas text-muted' : 'bg-accent/15 text-accent-dark')}>
                      {n.read ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted">{formatDateTime(n.createdAt)}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{n.message}</p>
                <div className="mt-2 flex gap-3">
                  {n.link && <Link to={n.link} onClick={() => { if (!n.read) markOne.mutate(n._id) }} className="text-[11px] font-semibold text-accent-dark hover:underline">View details →</Link>}
                  {!n.read && <button onClick={() => markOne.mutate(n._id)} className="text-[11px] font-semibold text-muted hover:text-ink">Mark as read</button>}
                </div>
              </div>
              <button onClick={() => remove.mutate(n._id)} className="self-start rounded-lg p-1.5 text-muted opacity-0 transition hover:bg-canvas hover:text-danger group-hover:opacity-100" aria-label="Delete notification"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <Pagination meta={data.meta} onPage={setPage} />
        </div>
      ) : <EmptyState icon={Bell} title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'} description="Updates about groups, offers and purchases will appear here." />}
    </div>
  )
}
