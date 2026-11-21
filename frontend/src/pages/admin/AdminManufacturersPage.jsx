import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Ban } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import Button from '../../components/ui/Button'

export default function AdminManufacturersPage() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [deactivating, setDeactivating] = useState(null)
  const { register, handleSubmit, reset } = useForm()
  const open = (m) => { setEditing(m || {}); reset(m ? { name: m.name, country: m.country, logo: m.logo, isFeatured: m.isFeatured } : { country: 'India', isFeatured: false }) }
  const save = useMutation({
    mutationFn: (v) => editing?._id ? api.patch(`/catalog/manufacturers/${editing._id}`, v) : api.post('/catalog/manufacturers', v),
    onSuccess: () => { toast.success('Manufacturer saved'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save'),
  })
  const deactivate = useMutation({
    mutationFn: (id) => api.delete(`/catalog/manufacturers/${id}`),
    onSuccess: () => { toast.success('Manufacturer deactivated'); setDeactivating(null); queryClient.invalidateQueries() },
  })
  const columns = [
    { key: 'name', header: 'Manufacturer', render: (r) => <span className="text-xs font-bold text-ink">{r.name}</span> },
    { key: 'country', header: 'Country' },
    { key: 'featured', header: 'Featured', render: (r) => r.isFeatured ? <Badge tone="accent">Featured</Badge> : <Badge tone="muted">No</Badge> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.isActive ? 'success' : 'muted'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ]
  return (
    <>
      <AdminList eyebrow="Catalog" title="Manufacturers" description="Manage car brands shown in the marketplace."
        queryKey="admin-manufacturers" endpoint="/catalog/manufacturers" columns={columns} searchPlaceholder="Search manufacturers…"
        actions={<Button variant="accent" onClick={() => open(null)}><Plus className="h-4 w-4" /> Add manufacturer</Button>}
        rowActions={(r) => <div className="flex gap-1"><button onClick={() => open(r)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>{r.isActive && <button onClick={() => setDeactivating(r)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger"><Ban className="h-4 w-4" /></button>}</div>} />
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title={editing?._id ? 'Edit manufacturer' : 'Add manufacturer'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate({ ...v, isFeatured: Boolean(v.isFeatured) }))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Name" {...register('name')} placeholder="Enter name" />
          <Input label="Country" {...register('country')} placeholder="Enter country" />
          <Input label="Logo URL (optional)" {...register('logo')} placeholder="Enter logo URL" />
          <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isFeatured')} /> Feature on homepage</label>
        </form>
      </Modal>
      <ConfirmDialog open={Boolean(deactivating)} onOpenChange={(v) => !v && setDeactivating(null)} title="Deactivate manufacturer?" description="It will no longer appear in the public marketplace." confirmLabel="Deactivate" destructive loading={deactivate.isPending} onConfirm={() => deactivate.mutate(deactivating._id)} />
    </>
  )
}
