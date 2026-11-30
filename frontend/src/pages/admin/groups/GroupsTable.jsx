import { Calendar, Clock, Car, Crown, MapPin } from 'lucide-react'
import { formatDate, formatDateTime } from '../../../lib/utils'
import GroupStatusBadge from './GroupStatusBadge'
import GroupActionsMenu from './GroupActionsMenu'

function memberCell(g) {
  const current = g.activeMemberCount ?? g.memberCount ?? 0
  const target = g.targetSize ?? g.targetMembers ?? 0
  const pct = target ? Math.min(100, Math.round((current / target) * 100)) : 0
  return (
    <div className="min-w-[150px]">
      <p className="text-sm font-semibold text-ink">{current}<span className="text-muted"> / {target}</span></p>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink/5">
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-muted">Min {g.minimumMembers ?? target} · Target {g.targetMembers ?? target} · Max {g.maxCapacity ?? target}</p>
    </div>
  )
}

function vehicleCell(g) {
  const v = g.vehicle || {}
  const name = [v.manufacturer?.name, v.model].filter(Boolean).join(' ') || '—'
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink"><Car className="h-3.5 w-3.5 shrink-0 text-muted" /><span className="truncate">{name}</span></p>
      {v.variant && <p className="mt-0.5 truncate text-xs text-muted">{v.variant}{v.year ? ` · ${v.year}` : ''}</p>}
    </div>
  )
}

export default function GroupsTable({ groups, statuses, loading, onView, onEdit, onDelete, onForceCancel }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm shadow-ink/5">
      {/* Desktop table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full table-fixed text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-canvas/70">
              <th className="w-[22%] px-5 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Group</th>
              <th className="w-[14%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Creator</th>
              <th className="w-[17%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Vehicle</th>
              <th className="w-[15%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Members</th>
              <th className="w-[11%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Status</th>
              <th className="w-[9%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Created</th>
              <th className="w-[10%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Join deadline</th>
              <th className="w-[5%] px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.map((g) => (
              <tr key={g._id} className="align-top transition hover:bg-canvas/50">
                <td className="px-5 py-4">
                  <button type="button" onClick={() => onView(g)} className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded">
                    <p className="line-clamp-2 text-sm font-bold text-ink hover:text-accent-dark">{g.title}</p>
                    {g.city && <p className="mt-1 flex items-center gap-1 text-[11px] text-muted"><MapPin className="h-3 w-3" />{g.city}{g.state ? `, ${g.state}` : ''}</p>}
                  </button>
                </td>
                <td className="px-4 py-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink/5 text-[10px] font-bold text-ink-soft">
                      {(g.createdBy?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-ink flex items-center gap-1"><Crown className="h-3 w-3 text-muted" />{g.createdBy?.name || 'Unknown'}</p>
                      {g.createdBy?.email && <p className="truncate text-[11px] text-muted">{g.createdBy.email}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4">{vehicleCell(g)}</td>
                <td className="px-4 py-4">{memberCell(g)}</td>
                <td className="px-4 py-4"><GroupStatusBadge status={g.status} statuses={statuses} /></td>
                <td className="px-4 py-4 text-[12px] text-ink-soft"><Calendar className="mb-1 h-3.5 w-3.5 text-muted" />{formatDate(g.createdAt)}</td>
                <td className="px-4 py-4 text-[12px] text-ink-soft"><Clock className="mb-1 h-3.5 w-3.5 text-muted" />{formatDateTime(g.joinDeadline)}</td>
                <td className="px-4 py-4 text-right">
                  <GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tablet */}
      <div className="hidden overflow-x-auto md:block lg:hidden">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-canvas/70">
              <th className="px-5 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Group</th>
              <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Vehicle</th>
              <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Members</th>
              <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted">Status</th>
              <th className="px-4 py-3.5 text-[11px] font-bold uppercase tracking-wide text-muted text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.map((g) => (
              <tr key={g._id} className="align-top transition hover:bg-canvas/50">
                <td className="px-5 py-4">
                  <button type="button" onClick={() => onView(g)} className="block w-full text-left">
                    <p className="line-clamp-2 text-sm font-bold text-ink">{g.title}</p>
                    <p className="mt-1 text-[11px] text-muted">{g.createdBy?.name || 'Unknown'} · {formatDate(g.createdAt)}</p>
                  </button>
                </td>
                <td className="px-4 py-4">{vehicleCell(g)}</td>
                <td className="px-4 py-4">{memberCell(g)}</td>
                <td className="px-4 py-4"><GroupStatusBadge status={g.status} statuses={statuses} /></td>
                <td className="px-4 py-4 text-right"><GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} /></td>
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
                <p className="text-sm font-bold text-ink break-words">{g.title}</p>
                <p className="mt-1 text-xs text-muted">{g.createdBy?.name || 'Unknown'}</p>
              </button>
              <div className="shrink-0"><GroupActionsMenu group={g} onView={onView} onEdit={onEdit} onDelete={onDelete} onForceCancel={onForceCancel} /></div>
            </div>
            <div className="mt-3"><GroupStatusBadge status={g.status} statuses={statuses} /></div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Vehicle</p><p className="mt-0.5 font-medium text-ink break-words">{[g.vehicle?.manufacturer?.name, g.vehicle?.model].filter(Boolean).join(' ') || '—'}{g.vehicle?.variant ? ` · ${g.vehicle.variant}` : ''}</p></div>
              <div className="rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Members</p><p className="mt-0.5 font-medium text-ink">{g.activeMemberCount ?? g.memberCount ?? 0} / {g.targetSize}</p></div>
              <div className="rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Created</p><p className="mt-0.5 font-medium text-ink">{formatDate(g.createdAt)}</p></div>
              <div className="rounded-lg bg-canvas/60 px-3 py-2"><p className="text-muted">Join deadline</p><p className="mt-0.5 font-medium text-ink">{formatDateTime(g.joinDeadline)}</p></div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
