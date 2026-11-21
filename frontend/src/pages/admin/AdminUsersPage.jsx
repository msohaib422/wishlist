import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Eye, BadgeCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Input, Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate } from '../../lib/utils'

export default function AdminUsersPage() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const { register, handleSubmit, reset } = useForm()

  const openEdit = (u) => { setEditing(u); reset({ name: u.name, phone: u.phone || '', city: u.city || '', state: u.state || '', isActive: String(u.isActive) }) }
  const openView = (u) => setViewing(u)

  const save = useMutation({
    mutationFn: (values) => api.patch(`/admin/users/${editing._id}`, { name: values.name, phone: values.phone, city: values.city, state: values.state, isActive: values.isActive === 'true' }),
    onSuccess: () => { toast.success('User updated'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update user'),
  })

  const decide = useMutation({
    mutationFn: ({ id, decision }) => api.patch(`/admin/users/${id}/decision`, { decision }),
    onSuccess: () => { toast.success('Verification updated'); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update verification'),
  })

  const columns = [
    { key: 'name', header: 'User', render: (r) => <div><p className="text-xs font-bold text-ink">{r.name}</p><p className="text-[11px] text-muted">{r.email}</p></div> },
    { key: 'role', header: 'Role', render: (r) => <Badge tone={r.role === 'admin' ? 'accent' : 'ink'}>{r.role}</Badge> },
    { key: 'city', header: 'Location', render: (r) => `${r.city || '—'}${r.state ? `, ${r.state}` : ''}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.verificationStatus || 'unverified'} /> },
    { key: 'joined', header: 'Joined', render: (r) => formatDate(r.createdAt) },
  ]

  return (
    <>
      <AdminList eyebrow="People" title="Users" description="Manage buyer accounts." queryKey="admin-users" endpoint="/admin/users" searchPlaceholder="Search name or email…"
        extraParams={{ role: 'buyer' }}
        filters={[{ key: 'status', label: 'All statuses', options: [{ value: 'verified', label: 'Verified' }, { value: 'unverified', label: 'Unverified' }] }]}
        columns={columns}
        rowActions={(r) => (
          <div className="flex items-center gap-1">
            <button onClick={() => openView(r)} title="View" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Eye className="h-4 w-4" /></button>
            <button onClick={() => openEdit(r)} title="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>
            {(r.verificationStatus || 'unverified') === 'verified' ? (
              <button onClick={() => decide.mutate({ id: r._id, decision: 'unverified' })} title="Revoke verification" className="rounded-lg p-2 text-danger hover:bg-danger/10"><XCircle className="h-4 w-4" /></button>
            ) : (
              <button onClick={() => decide.mutate({ id: r._id, decision: 'verified' })} title="Verify" className="rounded-lg p-2 text-success hover:bg-success/10"><BadgeCheck className="h-4 w-4" /></button>
            )}
          </div>
        )} />

      <Modal open={Boolean(viewing)} onOpenChange={(v) => !v && setViewing(null)} title="Buyer details" size="md">
        {viewing && (
          <div className="grid gap-3 text-sm">
            <div><span className="font-semibold text-ink-soft">Full name:</span> <span className="text-ink">{viewing.name}</span></div>
            <div><span className="font-semibold text-ink-soft">Email:</span> <span className="text-ink">{viewing.email}</span></div>
            <div><span className="font-semibold text-ink-soft">Phone:</span> <span className="text-ink">{viewing.phone || '—'}</span></div>
            <div><span className="font-semibold text-ink-soft">Location:</span> <span className="text-ink">{viewing.city || '—'}{viewing.state ? `, ${viewing.state}` : ''}</span></div>
            <div><span className="font-semibold text-ink-soft">Joined:</span> <span className="text-ink">{formatDate(viewing.createdAt)}</span></div>
            <div><span className="font-semibold text-ink-soft">Verification status:</span> <StatusBadge status={viewing.verificationStatus || 'unverified'} /></div>
            <div><span className="font-semibold text-ink-soft">Account active:</span> <span className="text-ink">{viewing.isActive ? 'Yes' : 'No'}</span></div>
            {viewing.avatar?.url && <div><img src={viewing.avatar.url} alt="" className="h-16 w-16 rounded-xl object-cover" /></div>}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title="Edit buyer" size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Name" {...register('name')} />
          <Input label="Phone" {...register('phone')} />
          <Input label="City" {...register('city')} />
          <Input label="State" {...register('state')} />
          <Select label="Account status" {...register('isActive')}><option value="true">Active</option><option value="false">Inactive</option></Select>
        </form>
      </Modal>
    </>
  )
}
