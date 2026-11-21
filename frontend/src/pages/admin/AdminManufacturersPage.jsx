import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Eye, Trash2, Ban, CheckCircle } from 'lucide-react'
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
  const [viewing, setViewing] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)
  const [deactivating, setDeactivating] = useState(null)
  const { register, handleSubmit, reset } = useForm()
  const open = (m) => { setEditing(m || {}); reset(m ? { name: m.name, country: m.country, logo: m.logo, isFeatured: m.isFeatured } : { country: 'India', isFeatured: false }) }
  const openView = (m) => setViewing(m)
  const save = useMutation({
    mutationFn: (v) => editing?._id ? api.patch(`/catalog/manufacturers/${editing._id}`, v) : api.post('/catalog/manufacturers', v),
    onSuccess: () => { toast.success('Manufacturer saved'); setEditing(null); reset({ country: 'India', isFeatured: false }); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save'),
  })
  const deactivate = useMutation({
    mutationFn: (id) => api.delete(`/catalog/manufacturers/${id}`),
    onSuccess: () => { toast.success('Manufacturer deactivated'); setDeactivating(null); queryClient.invalidateQueries() },
  })
  const changeStatus = useMutation({
    mutationFn: ({ id, isActive }) => api.patch(`/catalog/manufacturers/${id}`, { isActive }),
    onSuccess: () => { toast.success('Manufacturer status updated'); setStatusTarget(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update status'),
  })
  const columns = [
    { key: 'name', header: 'Manufacturer', className: 'text-center', render: (r) => <span className="text-xs font-bold text-ink">{r.name}</span> },
    { key: 'country', header: 'Country', className: 'text-center' },
    { key: 'featured', header: 'Featured', className: 'text-center', render: (r) => r.isFeatured ? <Badge tone="accent">Featured</Badge> : <Badge tone="muted">No</Badge> },
    { key: 'status', header: 'Status', className: 'text-center', render: (r) => <Badge tone={r.isActive ? 'success' : 'muted'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ]
  return (
    <>
      <AdminList eyebrow="Catalog" title="Manufacturers" description="Manage car brands shown in the marketplace."
        queryKey="admin-manufacturers" endpoint="/catalog/manufacturers" columns={columns} searchPlaceholder="Search manufacturers…"
        filters={[{ key: 'status', label: 'All Status', options: [{ value: 'featured', label: 'Featured' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] }]}
        actions={<Button variant="accent" onClick={() => open(null)}><Plus className="h-4 w-4" /> Add manufacturer</Button>}
        rowActionsClassName="text-center"
        rowActions={(r) => (
          <div className="flex items-center justify-center gap-1">
            <button onClick={() => openView(r)} title="View" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Eye className="h-4 w-4" /></button>
            <button onClick={() => open(r)} title="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>
            {r.isActive ? (
              <button onClick={() => setStatusTarget({ m: r, isActive: false })} title="Deactivate" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Ban className="h-4 w-4" /></button>
            ) : (
              <button onClick={() => setStatusTarget({ m: r, isActive: true })} title="Activate" className="rounded-lg p-2 text-success hover:bg-success/10"><CheckCircle className="h-4 w-4" /></button>
            )}
            <button onClick={() => setDeactivating(r)} title="Delete" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Trash2 className="h-4 w-4" /></button>
          </div>
        )} />
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title={editing?._id ? 'Edit manufacturer' : 'Add manufacturer'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate({ ...v, isFeatured: Boolean(v.isFeatured) }))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Name" {...register('name')} placeholder="Enter name" />
          <Input label="Country" {...register('country')} placeholder="Enter country" />
          <Input label="Logo URL (optional)" {...register('logo')} placeholder="Enter logo URL" />
          <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isFeatured')} /> Feature on homepage</label>
        </form>
      </Modal>
      <Modal open={Boolean(viewing)} onOpenChange={() => {}} onClose={() => setViewing(null)} dismissible={false} title="Manufacturer Details" size="sm">
        {viewing && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              {viewing.logo ? (
                <img src={viewing.logo} alt="" className="h-12 w-12 rounded-xl object-cover ring-1 ring-line" />
              ) : (
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-ink text-sm font-bold text-white">{(viewing.name || '?').slice(0, 2).toUpperCase()}</div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-bold text-ink">{viewing.name}</h3>
                <p className="truncate text-xs text-muted">{viewing.country || '—'}</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Country</p>
                <p className="mt-0.5 text-sm font-medium text-ink">{viewing.country || '—'}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Featured</p>
                <p className="mt-0.5 text-sm font-medium text-ink">{viewing.isFeatured ? 'Yes' : 'No'}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Status</p>
                <p className="mt-0.5 text-sm font-medium text-ink">{viewing.isActive ? 'Active' : 'Inactive'}</p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Created</p>
                <p className="mt-0.5 text-sm font-medium text-ink">{viewing.createdAt ? new Date(viewing.createdAt).toLocaleDateString() : '—'}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={Boolean(statusTarget)} onOpenChange={(v) => !v && setStatusTarget(null)} title={statusTarget?.isActive ? 'Activate manufacturer?' : 'Deactivate manufacturer?'} description={statusTarget?.isActive ? 'It will appear in the public marketplace.' : 'It will no longer appear in the public marketplace.'} confirmLabel={statusTarget?.isActive ? 'Activate' : 'Deactivate'} destructive={!statusTarget?.isActive} loading={changeStatus.isPending} onConfirm={() => changeStatus.mutate({ id: statusTarget.m._id, isActive: statusTarget.isActive })} />
      <ConfirmDialog open={Boolean(deactivating)} onOpenChange={(v) => !v && setDeactivating(null)} title="Deactivate manufacturer?" description="It will no longer appear in the public marketplace." confirmLabel="Deactivate" destructive loading={deactivate.isPending} onConfirm={() => deactivate.mutate(deactivating._id)} />
    </>
  )
}
