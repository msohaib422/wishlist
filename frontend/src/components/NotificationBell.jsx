import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Check, CheckCheck, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import api from '../lib/api'
import { useAuthStore } from '../store/authStore'
import { cn, formatDateTime } from '../lib/utils'

export default function NotificationBell({ dark = false }) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const role = useAuthStore((s) => s.user?.role)
  // Administrators use an admin-authorized endpoint; other roles keep the
  // ordinary recipient-scoped inbox. Both return only the caller's records.
  const base = role === 'admin' ? '/admin/notifications' : '/notifications'

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [base, 'unread-count'] })
    queryClient.invalidateQueries({ queryKey: [base, 'recent'] })
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  const { data: countData } = useQuery({
    queryKey: [base, 'unread-count'],
    queryFn: () => api.get(`${base}/unread-count`),
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  })
  const { data: listData, isLoading, isError, refetch } = useQuery({
    queryKey: [base, 'recent'],
    // List endpoint returns { data: [ ... ], meta } — there is no data.items.
    queryFn: () => api.get(`${base}?limit=8`),
    enabled: open,
    refetchInterval: open ? 10000 : false,
    refetchOnWindowFocus: true,
  })

  const markOne = useMutation({ mutationFn: (id) => api.post(`${base}/${id}/read`), onSuccess: invalidate })
  const markAll = useMutation({
    mutationFn: () => api.post(`${base}/read-all`),
    onSuccess: () => { invalidate(); toast.success('All notifications marked as read') },
    onError: () => toast.error('Could not mark notifications as read'),
  })

  const count = countData?.data?.count || 0
  const items = listData?.data || []

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        aria-expanded={open}
        className={cn('relative grid h-10 w-10 place-items-center rounded-xl transition', dark ? 'text-white/80 hover:bg-white/10' : 'text-ink-soft hover:bg-canvas')}
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-ink">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div>
                <p className="text-sm font-bold text-ink">Notifications</p>
                <p className="mt-0.5 text-[10px] text-muted">{count > 0 ? `${count} unread` : 'All caught up'}</p>
              </div>
              {count > 0 && (
                <button
                  type="button"
                  onClick={() => markAll.mutate()}
                  disabled={markAll.isPending}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-accent-dark transition hover:bg-canvas disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            <div className="max-h-[24rem] overflow-y-auto scrollbar-thin">
              {isLoading ? (
                <p className="p-8 text-center text-xs text-muted">Loading notifications…</p>
              ) : isError ? (
                <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
                  <p className="text-xs text-muted">Could not load notifications.</p>
                  <button type="button" onClick={() => refetch()} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-[11px] font-semibold text-ink transition hover:bg-canvas">
                    <RefreshCw className="h-3.5 w-3.5" /> Try again
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-canvas text-muted"><Bell className="h-5 w-5" /></span>
                  <p className="mt-3 text-sm font-bold text-ink">No notifications yet</p>
                  <p className="mt-1 max-w-[15rem] text-[11px] leading-relaxed text-muted">
                    Dealer registrations, group updates and purchase activity will appear here.
                  </p>
                </div>
              ) : (
                items.map((n) => (
                  <div key={n._id} className={cn('group flex items-start gap-2 border-b border-line px-4 py-3 last:border-0', !n.read && 'bg-accent/5', 'hover:bg-canvas')}>
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-line' : 'bg-accent')} />
                    <Link
                      to={n.link || '/notifications'}
                      onClick={() => { if (!n.read) markOne.mutate(n._id); setOpen(false) }}
                      className="min-w-0 flex-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-bold text-ink">{n.title}</p>
                        <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide', n.read ? 'bg-canvas text-muted' : 'bg-accent/15 text-accent-dark')}>
                          {n.read ? 'Read' : 'Unread'}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{n.message}</p>
                      <p className="mt-1 text-[10px] text-muted/80">{formatDateTime(n.createdAt)}</p>
                    </Link>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markOne.mutate(n._id)}
                        disabled={markOne.isPending}
                        aria-label={`Mark "${n.title}" as read`}
                        title="Mark as read"
                        className="mt-0.5 rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-success disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <Link to="/notifications" onClick={() => setOpen(false)} className="block bg-canvas/60 py-2.5 text-center text-xs font-semibold text-ink transition hover:bg-canvas">
              View all notifications
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
