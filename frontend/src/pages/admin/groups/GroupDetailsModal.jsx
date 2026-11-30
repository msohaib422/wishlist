import { useQuery } from '@tanstack/react-query'
import {
  Calendar, MapPin, Users, Target, Crown, Clock, Car, FileText, ShieldCheck,
  Activity as ActivityIcon, Pencil, Ban, Trash2, UserCheck, CircleDot, Info,
} from 'lucide-react'
import api from '../../../lib/api'
import { Modal } from '../../../components/ui/Modal'
import { Badge } from '../../../components/ui/Badge'
import Button from '../../../components/ui/Button'
import { Skeleton } from '../../../components/ui/States'
import { Progress } from '../../../components/ui/Misc'
import { formatDate, formatDateTime, initials } from '../../../lib/utils'
import GroupStatusBadge from './GroupStatusBadge'

function Field({ label, value, icon: Icon }) {
  return (
    <div className="rounded-xl border border-line bg-canvas/50 px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {Icon && <Icon className="h-3.5 w-3.5" />} {label}
      </div>
      <p className="mt-1.5 text-sm font-medium text-ink break-words">{value ?? <span className="text-muted">—</span>}</p>
    </div>
  )
}

const memberStatusTone = { active: 'success', left: 'muted', removed: 'danger' }

function SectionTitle({ icon: Icon, children, hint }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
        {Icon && <Icon className="h-4 w-4 text-accent-dark" />} {children}
      </h3>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  )
}

export default function GroupDetailsModal({ open, onOpenChange, groupId, statuses, onEdit, onForceCancel, onDelete }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-group', groupId],
    queryFn: () => api.get(`/admin/groups/${groupId}`),
    enabled: open && Boolean(groupId),
  })

  const membersQuery = useQuery({
    queryKey: ['admin-group-members', groupId],
    queryFn: () => api.get(`/admin/groups/${groupId}/members`),
    enabled: open && Boolean(groupId),
  })

  const activityQuery = useQuery({
    queryKey: ['admin-group-activity', groupId],
    queryFn: () => api.get(`/admin/groups/${groupId}/activity`),
    enabled: open && Boolean(groupId),
  })

  const group = data?.data?.group
  const members = membersQuery.data?.data?.members || data?.data?.members || []
  const overview = membersQuery.data?.data?.overview || data?.data?.memberOverview || null
  const activeMemberCount = membersQuery.data?.data?.activeMemberCount ?? data?.data?.activeMemberCount ?? group?.activeMemberCount ?? 0
  const activity = activityQuery.data?.data?.activity || []

  const vehicleName = group?.vehicle
    ? [group.vehicle.manufacturer?.name, group.vehicle.model].filter(Boolean).join(' ') + (group.vehicle.variant ? ` · ${group.vehicle.variant}` : '')
    : ''

  const canCancel = group && !['completed', 'cancelled', 'no_deal', 'expired'].includes(group.status)

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={group?.title || 'Group details'}
      size="xl"
      dismissible
      footer={
        group ? (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
            <Button variant="outline" onClick={() => { onOpenChange(false); onEdit?.(group) }}><Pencil className="h-4 w-4" /> Edit</Button>
            <Button variant="danger" onClick={() => { onOpenChange(false); onForceCancel?.(group) }} disabled={!canCancel}><Ban className="h-4 w-4" /> Force cancel</Button>
            <Button variant="danger" onClick={() => { onOpenChange(false); onDelete?.(group) }}><Trash2 className="h-4 w-4" /> Delete</Button>
          </>
        ) : null
      }
    >
      {isLoading ? (
        <div className="space-y-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div>
      ) : isError ? (
        <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-6 text-center">
          <p className="text-sm font-semibold text-ink">Couldn't load group details.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Try again</Button>
        </div>
      ) : group ? (
        <div className="space-y-6">
          {/* header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <GroupStatusBadge status={group.status} statuses={statuses} />
                {group.statusTerminal && <Badge tone="muted">Closed</Badge>}
              </div>
              <h2 className="mt-2 text-lg font-extrabold tracking-tight text-ink break-words">{group.title}</h2>
              <p className="mt-1 text-xs text-muted">Created {formatDateTime(group.createdAt)} · {vehicleName}</p>
            </div>
          </div>

          {group.status === 'cancelled' && (
            <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-xs text-ink-soft">
              <p className="font-semibold text-danger">Group cancelled{group.cancelledAt ? ` on ${formatDateTime(group.cancelledAt)}` : ''}</p>
              {group.cancellationReason && <p className="mt-1"><span className="font-semibold text-ink">Reason:</span> {group.cancellationReason}</p>}
              {group.closeReason && <p className="mt-0.5 text-muted">Close reason: {group.closeReason}</p>}
            </div>
          )}

          {/* group overview */}
          <section>
            <SectionTitle icon={CircleDot}>Group overview</SectionTitle>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Group name" value={group.title} />
              <Field label="Status" value={<GroupStatusBadge status={group.status} statuses={statuses} />} />
              <Field label="Group creator" value={group.createdBy?.name ? `${group.createdBy.name}${group.createdBy.email ? ` · ${group.createdBy.email}` : ''}` : 'Unknown'} icon={Crown} />
              <Field label="Preferred city" value={[group.city, group.state].filter(Boolean).join(', ') || null} icon={MapPin} />
              <Field label="Creation date" value={formatDate(group.createdAt)} icon={Calendar} />
              <Field label="Joining deadline (group deadline)" value={formatDateTime(group.joinDeadline)} icon={Clock} />
              <Field label="Expected purchase timeframe" value={group.expectedPurchaseTimeframe || null} icon={Clock} />
              <Field label="Purchase deadline" value={group.purchaseDeadline ? formatDateTime(group.purchaseDeadline) : null} icon={Clock} />
              <Field label="Minimum members" value={group.minimum ?? group.minimumMembers ?? group.targetSize} icon={Users} />
              <Field label="Target members" value={group.target ?? group.targetMembers ?? group.targetSize} icon={Target} />
              <Field label="Maximum members" value={(group.unlimited ?? group.maxCapacityUnlimited) ? 'Unlimited' : (group.maximum ?? group.maxCapacity ?? group.targetSize)} icon={Users} />
              <Field label="Current membership" value={`${activeMemberCount} member${activeMemberCount === 1 ? '' : 's'}`} icon={UserCheck} />
              <Field label="Additional requirements" value={group.additionalRequirements || null} icon={ShieldCheck} />
              <Field label="Voting round" value={group.votingRound ?? 1} icon={Info} />
            </div>
          </section>

          {/* vehicle */}
          <section>
            <SectionTitle icon={Car}>Vehicle</SectionTitle>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <Field label="Manufacturer" value={group.vehicle?.manufacturer?.name || null} />
              <Field label="Model" value={group.vehicle?.model || null} />
              <Field label="Variant" value={group.vehicle?.variant || null} />
              <Field label="Year" value={group.vehicle?.year || null} />
              <Field label="Fuel type" value={group.vehicle?.fuelType || null} />
              <Field label="Transmission" value={group.vehicle?.transmission || null} />
            </div>
          </section>

          {/* description */}
          <section>
            <SectionTitle icon={FileText}>Description</SectionTitle>
            <p className="rounded-xl border border-line bg-canvas/50 px-4 py-3 text-sm text-ink-soft break-words">
              {group.description || <span className="text-muted">No description provided.</span>}
            </p>
          </section>

          {/* members */}
          <section>
            <SectionTitle icon={Users} hint={overview ? `${overview.active} active · ${overview.left} left · ${overview.removed} removed · ${overview.total} total` : undefined}>
              Members ({activeMemberCount})
            </SectionTitle>
            {membersQuery.isLoading ? (
              <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
            ) : members.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No members found.</p>
            ) : (
              <>
                {(group.target ?? group.targetSize) && (
                  <div className="mb-3">
                    <Progress value={group.progressPercent ?? 0} label={`Membership ${activeMemberCount}/${group.target ?? group.targetSize}`} />
                  </div>
                )}
                <div className="overflow-hidden rounded-xl border border-line">
                  <ul className="divide-y divide-line">
                    {members.map((m) => (
                      <li key={m._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink/5 text-xs font-bold text-ink-soft">
                          {m.user?.avatar?.url ? <img src={m.user.avatar.url} alt="" className="h-9 w-9 rounded-full object-cover" /> : initials(m.user?.name || '?')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-ink truncate">{m.user?.name || 'Unavailable user'}</p>
                            {m.isCreator && <Badge tone="accent"><Crown className="h-3 w-3" /> Creator</Badge>}
                            <Badge tone={memberStatusTone[m.status] || 'muted'}>{m.status}</Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted break-all">
                            {m.user?.email || '—'}{m.user?.phone ? ` · ${m.user.phone}` : ''}
                            {m.user?.city ? ` · ${m.user.city}${m.user.state ? `, ${m.user.state}` : ''}` : ''}
                          </p>
                          {!m.userAvailable && <p className="mt-0.5 text-xs text-danger">User information unavailable; membership record preserved.</p>}
                        </div>
                        <div className="text-right text-xs text-muted">
                          <p>Joined {formatDate(m.joinedAt)}</p>
                          {m.leftAt && <p className="mt-0.5">Left {formatDate(m.leftAt)}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </section>

          {/* activity */}
          <section>
            <SectionTitle icon={ActivityIcon} hint="Chronological">Group activity</SectionTitle>
            {activityQuery.isLoading ? (
              <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
            ) : activity.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No activity recorded.</p>
            ) : (
              <ol className="relative space-y-3 border-l border-line pl-4">
                {activity.map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent" />
                    <div className="rounded-xl border border-line bg-canvas/50 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-ink">{a.title}</p>
                        <p className="text-[11px] text-muted">{formatDateTime(a.at)}</p>
                      </div>
                      {a.description && <p className="mt-0.5 text-xs text-ink-soft break-words">{a.description}</p>}
                      {a.actorName && <p className="mt-0.5 text-[11px] text-muted">by {a.actorName}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      ) : null}
    </Modal>
  )
}
