import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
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
  const { register, handleSubmit, reset } = useForm()
  const open = (u) => { setEditing(u); reset({ name: u.name, role: u.role, isActive: String(u.isActive) }) }
  const save = useMutation({
    mutationFn: (values) => api.patch(`/admin/users/${editing._id}`, { ...values, isActive: values.isActive === 'true' }),
    onSuccess: () => { toast.success('User updated'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update user'),
  })
  const columns = [
    { key: 'name', header: 'User', render: (r) => <div><p className="text-xs font-bold text-ink">{r.name}</p><p className="text-[11px] text-muted">{r.email}</p></div> },
    { key: 'role', header: 'Role', render: (r) => <Badge tone={r.role === 'admin' ? 'accent' : 'ink'}>{r.role}</Badge> },
    { key: 'city', header: 'Location', render: (r) => `${r.city || '—'}${r.state ? `, ${r.state}` : ''}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'verified' : 'cancelled'} /> },
    { key: 'joined', header: 'Joined', render: (r) => formatDate(r.createdAt) },
  ]
  return (
    <>
      <AdminList eyebrow="People" title="Users" description="Manage buyer, dealer and admin accounts." queryKey="admin-users" endpoint="/admin/users" searchPlaceholder="Search name or email…"
        filters={[{ key: 'role', label: 'All roles', options: ['buyer', 'dealer', 'admin'] }, { key: 'isActive', label: 'All statuses', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }]}
        columns={columns} rowActions={(r) => <button onClick={() => open(r)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>} />
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title="Edit user" size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Name" {...register('name')} />
          <Select label="Role" {...register('role')}><option value="buyer">Buyer</option><option value="dealer">Dealer</option><option value="admin">Admin</option></Select>
          <Select label="Account status" {...register('isActive')}><option value="true">Active</option><option value="false">Inactive</option></Select>
        </form>
      </Modal>
    </>
  )
}
