import { useState, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Ban, Upload, Eye, Trash2, CheckCircle } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Input, Select } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from '../../lib/constants'
import { formatINR } from '../../lib/utils'

const BODY_TYPE_OPTIONS = ['Hatchback', 'Sedan', 'SUV', 'MUV', 'Coupe', 'Convertible', 'Pickup', 'Van']
const FUEL_TYPE_OPTIONS = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid']
const TRANSMISSION_OPTIONS = ['Manual', 'Automatic', 'AMT']

const emptyToUndefined = (v) => (v === '' || v === null || v === undefined ? undefined : v)

const vehicleSchema = z.object({
  manufacturer: z.string().optional().or(z.literal('')),
  model: z.string().trim().max(80).optional().or(z.literal('')),
  variant: z.string().trim().max(120).optional().or(z.literal('')),
  year: z.preprocess(emptyToUndefined, z.coerce.number().int('Year must be a whole number').min(1990, 'Year must be 1990 or later').max(2100, 'Year must be 2100 or earlier').optional()),
  bodyType: z.preprocess(emptyToUndefined, z.enum(BODY_TYPE_OPTIONS, { errorMap: () => ({ message: 'Please select a valid body type' }) }).optional()),
  fuelType: z.preprocess(emptyToUndefined, z.enum(FUEL_TYPE_OPTIONS, { errorMap: () => ({ message: 'Please select a valid fuel type' }) }).optional()),
  transmission: z.preprocess(emptyToUndefined, z.enum(TRANSMISSION_OPTIONS, { errorMap: () => ({ message: 'Please select a valid transmission' }) }).optional()),
  exShowroomPrice: z.preprocess(emptyToUndefined, z.coerce.number({ invalid_type_error: 'Price must be a valid number' }).min(0, 'Price must be a non-negative number').optional()),
  seats: z.preprocess(emptyToUndefined, z.coerce.number().int('Seats must be a whole number').min(1).max(12).optional()),
  engine: z.string().max(80).optional().or(z.literal('')),
  mileage: z.string().max(60).optional().or(z.literal('')),
  power: z.string().max(60).optional().or(z.literal('')),
  image: z.string().trim().optional().or(z.literal('')).refine((v) => !v || /^https?:\/\//i.test(v), 'Image URL is invalid'),
  isFeatured: z.boolean().optional(),
  isPopular: z.boolean().optional(),
})

export default function AdminVehiclesPage() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [statusTarget, setStatusTarget] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [fileError, setFileError] = useState('')
  const fileInputRef = useRef(null)
  const [deactivating, setDeactivating] = useState(null)
  const [listResetToken, setListResetToken] = useState(0)
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm({ resolver: zodResolver(vehicleSchema), defaultValues: { year: 2024, seats: 5, bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic', isFeatured: false, isPopular: false } })
  const { data: manufacturers } = useQuery({ queryKey: ['manufacturers', 'all'], queryFn: () => api.get('/catalog/manufacturers') })

  const openView = (v) => setViewing(v)
  const open = (v) => {
    setEditing(v || {})
    reset(v ? { ...v, manufacturer: v.manufacturer?._id || v.manufacturer, image: v.images?.[0]?.url || '' } : { year: 2024, seats: 5, bodyType: 'SUV', fuelType: 'Petrol', transmission: 'Automatic', isFeatured: false, isPopular: false })
    setImageFile(null)
    setImagePreview(v?.images?.[0]?.url || null)
    setFileError('')
  }
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0] || null
    if (!file) return
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
      setFileError('Please select a valid image file (JPG, JPEG, PNG, WEBP)')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError('Image must be smaller than 5MB')
      return
    }
    setFileError('')
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }
  const removeImage = () => {
    setImageFile(null)
    setImagePreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }
  const save = useMutation({
    mutationFn: async (v) => {
      const { image, ...rest } = v
      let images
      if (imageFile) {
        const form = new FormData()
        form.append('file', imageFile)
        form.append('folder', 'vehicles')
        const uploaded = await api.post('/upload/image', form, { headers: { 'Content-Type': 'multipart/form-data' } })
        images = [{ url: uploaded.data.url, publicId: uploaded.data.publicId }]
      } else if (image && String(image).trim()) {
        images = [{ url: String(image).trim() }]
      }
      const payload = { ...rest, ...(images ? { images } : {}) }
      return editing?._id ? api.patch(`/catalog/vehicles/${editing._id}`, payload) : api.post('/catalog/vehicles', payload)
    },
    onSuccess: async (res) => { toast.success('Vehicle saved'); setEditing(null); setImageFile(null); setImagePreview(null); const created = res?.data; if (created?._id) { const updater = (old) => { if (!old?.data || !Array.isArray(old.data)) return old; if (old.data.some((v) => v._id === created._id)) return old; return { ...old, data: [created, ...old.data], meta: old.meta ? { ...old.meta, total: (old.meta.total || 0) + 1 } : old.meta } }; queryClient.setQueriesData({ queryKey: ['admin-vehicles'] }, updater); queryClient.setQueriesData({ queryKey: ['vehicles'] }, updater) } setListResetToken((n) => n + 1); await queryClient.refetchQueries({ queryKey: ['admin-vehicles'] }); await queryClient.refetchQueries({ queryKey: ['vehicles'] }) },
    onError: (e) => {
      const details = e.response?.data?.details
      if (Array.isArray(details)) {
        details.forEach(({ field, messages }) => {
          const name = field === 'images' ? 'image' : field
          if (name && messages?.length) setError(name, { message: messages[0] })
        })
      }
      toast.error(e.response?.data?.message || 'Could not save vehicle')
    },
  })
  const deleteVehicle = useMutation({
    mutationFn: (id) => api.delete(`/catalog/vehicles/${id}`),
    onSuccess: () => { toast.success('Vehicle deleted'); setDeleting(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete vehicle'),
  })
  const changeStatus = useMutation({
    mutationFn: ({ id, isActive }) => api.patch(`/catalog/vehicles/${id}`, { isActive }),
    onSuccess: () => { toast.success('Vehicle status updated'); setStatusTarget(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update status'),
  })
  const columns = [
    { key: 'vehicle', header: 'Vehicle', className: 'text-center', render: (r) => <div className="text-center"><p className="text-xs font-bold text-ink">{r.manufacturer?.name} {r.model}</p><p className="text-[11px] text-muted">{r.variant} · {r.year}</p></div> },
    { key: 'body', header: 'Body / fuel', className: 'text-center', render: (r) => `${r.bodyType} · ${r.fuelType}` },
    { key: 'price', header: 'Price', className: 'text-center', render: (r) => formatINR(r.exShowroomPrice, true) },
    { key: 'featured', header: 'Flag', className: 'text-center', render: (r) => r.isFeatured ? <Badge tone="accent">Featured</Badge> : <Badge tone="muted">—</Badge> },
    { key: 'status', header: 'Status', className: 'text-center', render: (r) => <Badge tone={r.isActive ? 'success' : 'muted'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ]
  return (
    <>
      <AdminList eyebrow="Catalog" title="Vehicles" description="Manage models, variants, pricing and imagery."
        queryKey="admin-vehicles" endpoint="/catalog/vehicles" searchPlaceholder="Search model or variant…" resetPageToken={listResetToken}
        filters={[{ key: 'status', label: 'All Status', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] }, { key: 'bodyType', label: 'All body types', options: BODY_TYPES }, { key: 'fuelType', label: 'All fuels', options: FUEL_TYPES }]}
        columns={columns} rowActionsClassName="text-center" actions={<Button variant="accent" onClick={() => open(null)}><Plus className="h-4 w-4" /> Add vehicle</Button>}
        rowActions={(r) => (
          <div className="flex items-center justify-center gap-1">
            <button onClick={() => openView(r)} title="View" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Eye className="h-4 w-4" /></button>
            <button onClick={() => open(r)} title="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>
            {r.isActive ? (
              <button onClick={() => setStatusTarget({ v: r, isActive: false })} title="Deactivate" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Ban className="h-4 w-4" /></button>
            ) : (
              <button onClick={() => setStatusTarget({ v: r, isActive: true })} title="Activate" className="rounded-lg p-2 text-success hover:bg-success/10"><CheckCircle className="h-4 w-4" /></button>
            )}
            <button onClick={() => setDeleting(r)} title="Delete" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Trash2 className="h-4 w-4" /></button>
          </div>
        )} />
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title={editing?._id ? 'Edit vehicle' : 'Add vehicle'} description="Changes appear immediately in the marketplace." size="xl"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save vehicle</Button></>}>
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
          <Select label="Manufacturer" {...register('manufacturer')} error={errors.manufacturer?.message} className="sm:col-span-1">
            <option value="">Select…</option>
            {(manufacturers?.data || []).map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </Select>
          <Input label="Model" {...register('model')} error={errors.model?.message} placeholder="Enter model name" />
          <Input label="Variant" {...register('variant')} error={errors.variant?.message} placeholder="Enter variant" />
          <Input label="Year" type="number" {...register('year')} error={errors.year?.message} placeholder="Enter year" />
          <Select label="Body type" {...register('bodyType')} error={errors.bodyType?.message}>{BODY_TYPES.map((b) => <option key={b}>{b}</option>)}</Select>
          <Select label="Fuel type" {...register('fuelType')} error={errors.fuelType?.message}>{FUEL_TYPES.map((b) => <option key={b}>{b}</option>)}</Select>
          <Select label="Transmission" {...register('transmission')} error={errors.transmission?.message}>{TRANSMISSIONS.map((b) => <option key={b}>{b}</option>)}</Select>
          <Input label="Ex-showroom price (Rs.)" type="number" {...register('exShowroomPrice')} error={errors.exShowroomPrice?.message} placeholder="Enter ex-showroom price" />
          <Input label="Seats" type="number" {...register('seats')} error={errors.seats?.message} placeholder="Enter number of seats" />
          <Input label="Engine" {...register('engine')} error={errors.engine?.message} placeholder="Enter engine details" />
          <Input label="Mileage" {...register('mileage')} error={errors.mileage?.message} placeholder="Enter mileage" />
          <Input label="Power" {...register('power')} error={errors.power?.message} placeholder="Enter power" />
          <Input label="Vehicle Image URL" {...register('image')} error={errors.image?.message} className="sm:col-span-2" placeholder="https://example.com/vehicle.jpg" />
          <div className="sm:col-span-2 space-y-2">
            <span className="block text-xs font-semibold text-ink-soft">Choose Image File</span>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-canvas/60 p-3 transition hover:border-accent">
              <Upload className="h-5 w-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-ink">Select vehicle image</p>
                <p className="text-[11px] text-muted">JPG, JPEG, PNG, WEBP up to 5MB</p>
              </div>
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={handleFileSelect} />
            </label>
            {fileError && <span className="block text-xs text-danger">{fileError}</span>}
            {imagePreview && (
              <div className="relative">
                <img src={imagePreview} alt="Vehicle preview" className="h-40 w-full rounded-xl object-cover ring-1 ring-line" />
                <button type="button" onClick={removeImage} className="absolute right-2 top-2 rounded-lg bg-ink/70 px-2 py-1 text-xs font-semibold text-white">Remove</button>
              </div>
            )}
            {imageFile && <p className="text-[11px] text-accent-dark">{imageFile.name} ready to upload</p>}
          </div>
          <div className="flex items-end gap-4 sm:col-span-3">
            <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isFeatured')} /> Featured</label>
            <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" {...register('isPopular')} /> Popular</label>
          </div>
        </form>
      </Modal>
      <Modal open={Boolean(viewing)} onOpenChange={() => {}} onClose={() => setViewing(null)} dismissible={false} title="Vehicle Details" size="lg">
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 border-b border-line pb-4">
              {viewing.images?.[0]?.url ? (
                <img src={viewing.images[0].url} alt="" className="h-14 w-14 rounded-2xl object-cover ring-1 ring-line" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-sm font-bold text-white">{(viewing.model || '?').slice(0,2).toUpperCase()}</div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-bold text-ink">{viewing.manufacturer?.name} {viewing.model}</h3>
                <p className="truncate text-sm text-muted">{viewing.variant} · {viewing.year}</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Body / fuel</p><p className="mt-0.5 text-sm font-medium text-ink">{viewing.bodyType} · {viewing.fuelType}</p></div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Price</p><p className="mt-0.5 text-sm font-medium text-ink">{formatINR(viewing.exShowroomPrice, true)}</p></div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Transmission</p><p className="mt-0.5 text-sm font-medium text-ink">{viewing.transmission || '—'}</p></div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Seats</p><p className="mt-0.5 text-sm font-medium text-ink">{viewing.seats ?? '—'}</p></div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Status</p><p className="mt-0.5 text-sm font-medium text-ink">{viewing.isActive ? 'Active' : 'Inactive'}</p></div>
              <div className="rounded-xl border border-line bg-canvas/40 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Featured</p><p className="mt-0.5 text-sm font-medium text-ink">{viewing.isFeatured ? 'Yes' : 'No'}</p></div>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={Boolean(statusTarget)} onOpenChange={(v) => !v && setStatusTarget(null)} title={statusTarget?.isActive ? 'Activate vehicle?' : 'Deactivate vehicle?'} description={statusTarget?.isActive ? 'It will appear in the public marketplace.' : 'It will be hidden from the public marketplace.'} confirmLabel={statusTarget?.isActive ? 'Activate' : 'Deactivate'} destructive={!statusTarget?.isActive} loading={changeStatus.isPending} onConfirm={() => changeStatus.mutate({ id: statusTarget.v._id, isActive: statusTarget.isActive })} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} title="Delete vehicle?" description="It will be removed from the active list." confirmLabel="Delete" destructive loading={deleteVehicle.isPending} onConfirm={() => deleteVehicle.mutate(deleting._id)} />
    </>
  )
}
