import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Ban } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Input, Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from '../../lib/constants'
import { formatINR } from '../../lib/utils'

export default function AdminVehiclesPage() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [deactivating, setDeactivating] = useState(null)
  const { register, handleSubmit, reset } = useForm()
  const { data: manufacturers } = useQuery({ queryKey: ['manufacturers', 'all'], queryFn: () => api.get('/catalog/manufacturers') })

  const open = (v) => {
    setEditing(v || {})
    reset(v ? { ...v, manufacturer: v.manufacturer?._id || v.manufacturer, image: v.images?.[0]?.url || '' } : { year: 2024, seats: 5, bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic' })
  }
  const save = useMutation({
    mutationFn: (v) => {
      const { image, ...rest } = v
      const payload = { ...rest, images: image ? [{ url: image }] : [] }
      return editing?._id ? api.patch(`/catalog/vehicles/${editing._id}`, payload) : api.post('/catalog/vehicles', payload)
    },
    onSuccess: () => { toast.success('Vehicle saved'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save vehicle'),
  })
  const deactivate = useMutation({
    mutationFn: (id) => api.delete(`/catalog/vehicles/${id}`),
    onSuccess: () => { toast.success('Vehicle deactivated'); setDeactivating(null); queryClient.invalidateQueries() },
  })
  const columns = [
    { key: 'vehicle', header: 'Vehicle', render: (r) => <div><p className="text-xs font-bold text-ink">{r.manufacturer?.name} {r.model}</p><p className="text-[11px] text-muted">{r.variant} · {r.year}</p></div> },
    { key: 'body', header: 'Body / fuel', render: (r) => `${r.bodyType} · ${r.fuelType}` },
    { key: 'price', header: 'Price', render: (r) => formatINR(r.exShowroomPrice, true) },
    { key: 'featured', header: 'Flag', render: (r) => r.isFeatured ? <Badge tone="accent">Featured</Badge> : <Badge tone="muted">—</Badge> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.isActive ? 'success' : 'muted'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ]
  return (
    <>
      <AdminList eyebrow="Catalog" title="Vehicles" description="Manage models, variants, pricing and imagery."
        queryKey="admin-vehicles" endpoint="/catalog/vehicles" searchPlaceholder="Search model or variant…"
        filters={[{ key: 'bodyType', label: 'All body types', options: BODY_TYPES }, { key: 'fuelType', label: 'All fuels', options: FUEL_TYPES }]}
        columns={columns} actions={<Button variant="accent" onClick={() => open(null)}><Plus className="h-4 w-4" /> Add vehicle</Button>}
        rowActions={(r) => <div className="flex gap-1"><button onClick={() => open(r)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>{r.isActive && <button onClick={() => setDeactivating(r)} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger"><Ban className="h-4 w-4" /></button>}</div>} />
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title={editing?._id ? 'Edit vehicle' : 'Add vehicle'} description="Changes appear immediately in the marketplace." size="xl"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save vehicle</Button></>}>
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
          <Select label="Manufacturer" {...register('manufacturer')} className="sm:col-span-1">
            <option value="">Select…</option>
            {(manufacturers?.data?.items || []).map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </Select>
          <Input label="Model" {...register('model')} placeholder="Enter model name" />
          <Input label="Variant" {...register('variant')} placeholder="Enter variant" />
          <Input label="Year" type="number" {...register('year')} placeholder="Enter year" />
          <Select label="Body type" {...register('bodyType')}>{BODY_TYPES.map((b) => <option key={b}>{b}</option>)}</Select>
          <Select label="Fuel type" {...register('fuelType')}>{FUEL_TYPES.map((b) => <option key={b}>{b}</option>)}</Select>
          <Select label="Transmission" {...register('transmission')}>{TRANSMISSIONS.map((b) => <option key={b}>{b}</option>)}</Select>
          <Input label="Ex-showroom price (₹)" type="number" {...register('exShowroomPrice')} placeholder="Enter ex-showroom price" />
          <Input label="Seats" type="number" {...register('seats')} placeholder="Enter number of seats" />
          <Input label="Engine" {...register('engine')} placeholder="Enter engine details" />
          <Input label="Mileage" {...register('mileage')} placeholder="Enter mileage" />
          <Input label="Power" {...register('power')} placeholder="Enter power" />
          <Input label="Image URL" {...register('image')} className="sm:col-span-2" placeholder="Enter image URL" />
          <div className="flex items-end gap-4 sm:col-span-3">
            <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isFeatured')} /> Featured</label>
            <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isPopular')} /> Popular</label>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={Boolean(deactivating)} onOpenChange={(v) => !v && setDeactivating(null)} title="Deactivate vehicle?" description="It will be hidden from the public marketplace." confirmLabel="Deactivate" destructive loading={deactivate.isPending} onConfirm={() => deactivate.mutate(deactivating._id)} />
    </>
  )
}
