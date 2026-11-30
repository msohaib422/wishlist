import { Car, Crown, MapPin } from 'lucide-react'
import { formatDate, formatDateTime } from '../../../lib/utils'
import GroupStatusBadge from './GroupStatusBadge'
import GroupActionsMenu from './GroupActionsMenu'

/**
 * Admin → Groups table.
 *
 * Layout contract (Wishlist admin): eight balanced columns
 *   Group · Creator · Vehicle · Members · Status · Created · Join Deadline · Actions
 * fit inside the available content area WITHOUT horizontal scrolling on
 * desktop/laptop. Long values truncate; nothing forces horizontal overflow;
 * nested containers cannot widen the table. Actions stay reachable.
 *
 * Creator: no avatar / initials; name + email; crown only for real creators.
 */

const COLS = [
  { key: 'group', label: 'Group', className: 'w-[18%]' },
  { key: 'creator', label: 'Creator', className: 'w-[16%]' },
  { key: 'vehicle', label: 'Vehicle', className: 'w-[14%]' },
  { key: 'members', label: 'Members', className: 'w-[14%]' },
  { key: 'status', label: 'Status', className: 'w-[10%]' },
  { key: 'created', label: 'Created', className: 'w-[9%]' },
  { key: 'deadline', label: 'Join Deadline', className: 'w-[11%]' },
  { key: 'actions', label: 'Actions', className: 'w-[8%] text-right' },
]

function memberCell(g) {
  const current = g.current ?? g.activeMemberCount ?? g.memberCount ?? 0
  const target = g.target ?? g.targetSize ?? g.targetMembers ?? 0
  const minimum = g.minimum ?? g.minimumMembers ?? target
  const unlimited = Boolean(g.unlimited ?? g.maxCapacityUnlimited)
  const maximum = unlimited ? 'Unlimited' : (g.maximum ?? g.maxCapacity ?? target)
  const pct = typeof g.progressPercent === 'number' ? g.progressPercent : (target ? Math.min(100, Math.round((current / target) * 100)) : 0)
  return (
    <div className="min-w-0 max-w-full">
      <p className="truncate text-sm font-semibold text-ink" title={`${current} of ${target}`}>{current}<span className="text-muted"> / {target}</span></p>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink/5">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
      <p className="mt-1.5 truncate text-[11px] leading-tight text-muted" title={`Min ${minimum} · Target ${target} · Max ${maximum}`}>Min {minimum} · Target {target} · Max {maximum}</p>
    </div>
  )
}

function vehicleCell(g) {
  const v = g.vehicle || {}
  const name = [v.manufacturer?.name, v.model].filter(Boolean).join(' ') || '—'
  const variantLine = [v.variant, v.year].filter(Boolean).join(' · ')
  return (
    <div className="min-w-0 max-w-full">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink" title={name}>
        <Car className="h-3.5 w-3.5 shrink-0 text-muted" />
        <span className="truncate">{name}</span>
      </p>
      {variantLine && <p className="mt-0.5 truncate text-xs text-muted" title={variantLine}>{variantLine}</p>}
    </div>
  )
}

function creatorCell(g) {
  const c = g.createdBy || null
  const name = c?.name || 'Unknown'
  const isCreator = Boolean(c) // this column is the group's actual creator record
  return (
    <div className="min-w-0 max-w-full">
      <p className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-ink" title={name}>
        {isCreator && <Crown className="h-3 w-3 shrink-0 text-muted" aria-label="Group creator" />}
        <span className="truncate">{name}</span>
      </p>
      {c?.email && <p className="truncate text-[11px] text-muted" title={c.email}>{c.email}</p>}
    </div>
  )
}

function groupCell(g, onView) {
  return (
    <button type="button" onClick={() => onView(g)} className="block w-full min-w-0 max-w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded" title={g.title}>
      <p className="line-clamp-2 break-words text-sm font-bold text-ink hover:text-accent-dark">{g.title}</p>
      {g.city && (
        <p className="mt-1 flex min-w-0 items-center gap-1 text-[11px] text-muted">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{g.city}{g.state ? `, ${g.state}` : ''}</span>
        </p>
      )}
    </button>
  )
}

export default function GroupsTable({ groups, statuses, loading, onView, onEdit, onDelete, onForceCancel }) {
  return (
    <div className="w-full max-w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-sm shadow-ink/5">
      {/* Desktop + laptop table — fits container, no horizontal scrolling */}
      <div className="hidden w-full max-w-full lg:block">
        <table className="w-full max-w-full table-fixed border-collapse text-left text-sm" style={{ tableLayout: 'fixed', width: '100%' }}>
          <colgroup>
            {COLS.map((c) => <col key={c.key} className={c.className} />)}
          </colgroup>
          <thead>
            <tr className="border-b border-line bg-canvas/70">
              {COLS.map((c) => (
                <th key={c.key} scope="col" className={`overflow-hidden px-3 py-3 text-[11px] font-bold uppercase tracking-wide text-muted ${c.key === 'actions' ? 'text-left' : ''}`}>
                  {c.key === 'actions'
                    ? <span className="block w-8 text-center">{c.label}</span>
                    : <span className="block truncate">{c.label}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.map((g) => (
              <tr key={g._id} className="align-top transition hover:bg-canvas/50">
                <td className="overflow-hidden px-3 py-3.5 first:pl-4">{groupCell(g, onView)}</td>
                <td className="overflow-hidden px-3 py-3.5">{creatorCell(g)}</td>
                <td className="overflow-hidden px-3 py-3.5">{vehicleCell(g)}</td>
                <td className="overflow-hidden px-3 py-3.5">{memberCell(g)}</td>
                <td className="overflow-hidden px-3 py-3.5">
                  <GroupStatusBadge status={g.status} statuses={statuses} className="max-w-full" />
                </td>
                <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft">
                  <span className="block truncate" title={formatDate(g.createdAt)}>{formatDate(g.createdAt)}</span>
                </td>
                <td className="overflow-hidden px-3 py-3.5 text-[12px] text-ink-soft">
                  <span className="block truncate" title={formatDateTime(g.joinDeadline)}>{formatDateTime(g.joinDeadline)}</span>
                </td>
                <td className="overflow-hidden px-3 py-3.5 text-right">
                  <GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tablet */}
      <div className="hidden w-full max-w-full md:block lg:hidden">
        <table className="w-full max-w-full table-fixed border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-canvas/70">
              <th className="w-[24%] overflow-hidden px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted"><span className="block truncate">Group</span></th>
              <th className="w-[20%] overflow-hidden px-3 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted"><span className="block truncate">Vehicle</span></th>
              <th className="w-[18%] overflow-hidden px-3 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted"><span className="block truncate">Members</span></th>
              <th className="w-[14%] overflow-hidden px-3 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted"><span className="block truncate">Status</span></th>
              <th className="w-[24%] overflow-hidden px-3 py-3.5 text-right text-[11px] font-bold uppercase tracking-wide text-muted"><span className="block truncate">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.map((g) => (
              <tr key={g._id} className="align-top transition hover:bg-canvas/50">
                <td className="overflow-hidden px-4 py-4">
                  {groupCell(g, onView)}
                  <p className="mt-1 truncate text-[11px] text-muted">{g.createdBy?.name || 'Unknown'} · {formatDate(g.createdAt)}</p>
                </td>
                <td className="overflow-hidden px-3 py-4">{vehicleCell(g)}</td>
                <td className="overflow-hidden px-3 py-4">{memberCell(g)}</td>
                <td className="overflow-hidden px-3 py-4"><GroupStatusBadge status={g.status} statuses={statuses} className="max-w-full" /></td>
                <td className="overflow-hidden px-3 py-4 text-right"><GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards (no horizontal overflow; no nested interactive elements) */}
      <ul className="divide-y divide-line md:hidden">
        {groups.map((g) => (
          <li key={g._id} className="px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <button type="button" onClick={() => onView(g)} className="min-w-0 flex-1 text-left">
                <p className="break-words text-sm font-bold text-ink">{g.title}</p>
                <p className="mt-1 truncate text-xs text-muted">{g.createdBy?.name || 'Unknown'}</p>
                {g.createdBy?.email && <p className="truncate text-[11px] text-muted">{g.createdBy.email}</p>}
              </button>
              <div className="shrink-0"><GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} /></div>
            </div>
            <div className="mt-3"><GroupStatusBadge status={g.status} statuses={statuses} /></div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Vehicle</p><p className="mt-0.5 truncate font-medium text-ink">{[g.vehicle?.manufacturer?.name, g.vehicle?.model].filter(Boolean).join(' ') || '—'}{g.vehicle?.variant ? ` · ${g.vehicle.variant}` : ''}</p></div>
              <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Members</p><p className="mt-0.5 font-medium text-ink">{g.current ?? g.activeMemberCount ?? g.memberCount ?? 0} / {g.target ?? g.targetSize}{(g.unlimited ?? g.maxCapacityUnlimited) ? ' · Max Unlimited' : ''}</p></div>
              <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Created</p><p className="mt-0.5 font-medium text-ink">{formatDate(g.createdAt)}</p></div>
              <div className="min-w-0 rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Join deadline</p><p className="mt-0.5 truncate font-medium text-ink">{formatDateTime(g.joinDeadline)}</p></div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
