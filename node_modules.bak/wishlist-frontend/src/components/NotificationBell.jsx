import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import api from '../lib/api'
import { cn, formatDateTime } from '../lib/utils'

export default function NotificationBell({ dark = false }) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()

  const { data } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api.get('/notifications/unread-count'),
    refetchInterval: 15000,
  })
  const { data: list, isLoading } = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => api.get('/notifications?limit=6'),
    enabled: open,
  })

  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('All notifications marked as read')
    },
  })

  const count = data?.data?.count || 0

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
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
          <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-bold text-ink">Notifications</p>
              {count > 0 && (
                <button onClick={() => markAll.mutate()} className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-dark hover:underline">
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto scrollbar-thin">
              {isLoading ? (
                <p className="p-6 text-center text-xs text-muted">Loading…</p>
              ) : list?.data?.items?.length ? (
                list.data.items.map((n) => (
                  <Link key={n._id} to={n.link || '/notifications'} onClick={() => setOpen(false)} className="block border-b border-line px-4 py-3 transition last:border-0 hover:bg-canvas">
                    <div className="flex items-start gap-2.5">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-line' : 'bg-accent')} />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink">{n.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{n.message}</p>
                        <p className="mt-1 text-[10px] text-muted/70">{formatDateTime(n.createdAt)}</p>
                      </div>
                    </div>
                  </Link>
                ))
              ) : (
                <p className="p-8 text-center text-xs text-muted">You're all caught up.</p>
              )}
            </div>
            <Link to="/notifications" onClick={() => setOpen(false)} className="block bg-canvas/60 py-2.5 text-center text-xs font-semibold text-ink hover:underline">
              View all notifications
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
