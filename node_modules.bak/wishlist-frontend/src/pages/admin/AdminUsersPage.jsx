import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Eye, BadgeCheck, XCircle, Trash2, User, Mail, Phone, MapPin, Calendar, ShieldCheck, ShieldX } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate } from '../../lib/utils'

export default function AdminUsersPage() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [verifyTarget, setVerifyTarget] = useState(null)
  const { register, handleSubmit, reset } = useForm()

  const openEdit = (u) => { setEditing(u); reset({ name: u.name, phone: u.phone || '', city: u.city || '', state: u.state || '', isActive: String(u.isActive) }) }
  const openView = (u) => setViewing(u)
  const openReject = (u) => { setRejecting(u); setReason('') }

  const save = useMutation({
    mutationFn: (values) => api.patch(`/admin/users/${editing._id}`, { name: values.name, phone: values.phone, city: values.city, state: values.state, isActive: values.isActive === 'true' }),
    onSuccess: () => { toast.success('User updated'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update user'),
  })

  const decide = useMutation({
    mutationFn: ({ id, decision, rejectionReason }) => api.patch(`/admin/users/${id}/decision`, { decision, reason: rejectionReason }),
    onSuccess: () => { toast.success('Verification updated'); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update verification'),
  })

  const confirmReject = () => {
    if (!reason.trim()) { toast.error('Rejection reason is required'); return }
    decide.mutate({ id: rejecting._id, decision: 'rejected', rejectionReason: reason.trim() }, {
      onSuccess: () => { setRejecting(null); setReason('') },
    })
  }

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/admin/users/${id}`),
    onSuccess: () => { toast.success('Buyer deleted'); setDeleting(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete buyer'),
  })

  const columns = [
    { key: 'name', header: 'User', className: 'text-center', render: (r) => <div className="text-center"><p className="text-xs font-bold text-ink">{r.name}</p><p className="text-[11px] text-muted break-all">{r.email}</p></div> },
    { key: 'city', header: 'Location', className: 'text-center', render: (r) => `${r.city || '—'}${r.state ? `, ${r.state}` : ''}` },
    { key: 'status', header: 'Status', className: 'text-center', render: (r) => <StatusBadge status={r.verificationStatus || 'unverified'} /> },
    { key: 'joined', header: 'Joined', className: 'text-center', render: (r) => formatDate(r.createdAt) },
  ]

  const v = viewing

  return (
    <>
      <AdminList eyebrow="People" title="Users" description="Manage buyer accounts." queryKey="admin-users" endpoint="/admin/users" searchPlaceholder="Search name or email…"
        extraParams={{ role: 'buyer' }}
        filters={[{ key: 'status', label: 'All statuses', options: [{ value: 'verified', label: 'Verified' }, { value: 'unverified', label: 'Unverified' }] }]}
        columns={columns}
        rowActionsClassName="text-center"
        rowActions={(r) => (
          <div className="flex items-center justify-center gap-1">
            <button onClick={() => openView(r)} title="View" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Eye className="h-4 w-4" /></button>
            <button onClick={() => openEdit(r)} title="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>
            <button onClick={() => setDeleting(r)} title="Delete" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Trash2 className="h-4 w-4" /></button>
            {(r.verificationStatus || 'unverified') === 'verified' ? (
              <button onClick={() => setVerifyTarget({ u: r, decision: 'unverified' })} title="Revoke verification" className="rounded-lg p-2 text-danger hover:bg-danger/10"><XCircle className="h-4 w-4" /></button>
            ) : (r.verificationStatus || 'unverified') === 'rejected' ? (
              <button onClick={() => setVerifyTarget({ u: r, decision: 'verified' })} title="Verify" className="rounded-lg p-2 text-success hover:bg-success/10"><BadgeCheck className="h-4 w-4" /></button>
            ) : (
              <>
                <button onClick={() => setVerifyTarget({ u: r, decision: 'verified' })} title="Verify" className="rounded-lg p-2 text-success hover:bg-success/10"><BadgeCheck className="h-4 w-4" /></button>
                <button onClick={() => openReject(r)} title="Reject" className="rounded-lg p-2 text-danger hover:bg-danger/10"><XCircle className="h-4 w-4" /></button>
              </>
            )}
          </div>
        )} />

      <Modal open={Boolean(v)} onOpenChange={() => {}} onClose={() => setViewing(null)} dismissible={false} title="Buyer Details" size="lg">
        {v && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 border-b border-line pb-4">
              {v.avatar?.url ? (
                <img src={v.avatar.url} alt="" className="h-14 w-14 rounded-2xl object-cover ring-1 ring-line" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-lg font-bold text-white">{(v.name || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}</div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-bold text-ink">{v.name}</h3>
                <p className="truncate text-sm text-muted">{v.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={v.verificationStatus || 'unverified'} />
                  <Badge tone={v.isActive ? 'success' : 'danger'}>{v.isActive ? 'Active account' : 'Inactive account'}</Badge>
                </div>
              </div>
            </div>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Profile Overview</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={User} label="Full name" value={v.name} />
                <InfoRow icon={Mail} label="Email address" value={v.email} />
                <InfoRow icon={ShieldCheck} label="Verification status" value={<StatusBadge status={v.verificationStatus || 'unverified'} />} />
                <InfoRow icon={ShieldX} label="Account status" value={v.isActive ? 'Active' : 'Inactive'} />
              </div>
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Personal Information</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={Phone} label="Phone number" value={v.phone || 'Not provided'} />
                <InfoRow icon={MapPin} label="City" value={v.city || 'Not provided'} />
                <InfoRow icon={MapPin} label="State" value={v.state || 'Not provided'} />
              </div>
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Account Information</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={Calendar} label="Registration date" value={formatDate(v.createdAt)} />
                <InfoRow icon={User} label="Role" value="Buyer" />
              </div>
            </section>

            {v.cnicImage?.url && (
              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">CNIC Image</h4>
                <img src={v.cnicImage.url} alt="CNIC" className="h-40 w-full rounded-xl object-cover ring-1 ring-line" />
              </section>
            )}

            {v.verificationStatus === 'rejected' && v.rejectionReason && (
              <section className="rounded-xl border border-danger/20 bg-danger/5 p-4">
                <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-danger">Rejection Reason</h4>
                <p className="text-sm text-ink">{v.rejectionReason}</p>
              </section>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title="Edit buyer" size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Name" {...register('name')} placeholder="Enter name" />
          <Input label="Phone" {...register('phone')} placeholder="Enter your phone number" />
          <Input label="City" {...register('city')} placeholder="Enter your city" />
          <Input label="State" {...register('state')} placeholder="Enter your state" />
          <Select label="Account status" {...register('isActive')}><option value="true">Active</option><option value="false">Inactive</option></Select>
        </form>
      </Modal>

      <Modal open={Boolean(rejecting)} onOpenChange={(v) => !v && setRejecting(null)} title="Reject buyer verification" size="sm"
        footer={<><Button variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" loading={decide.isPending} onClick={confirmReject}>Confirm Rejection</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-muted">Provide a reason for rejecting this buyer's verification request. This reason will be shared with the buyer.</p>
          <Textarea label="Rejection reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Incomplete profile information" />
          {!reason.trim() && <p className="text-xs text-danger">Rejection reason is required.</p>}
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(verifyTarget)} onOpenChange={(v) => !v && setVerifyTarget(null)} title={verifyTarget?.decision === 'verified' ? 'Verify user?' : 'Unverify user?'} description={verifyTarget?.decision === 'verified' ? 'Are you sure you want to verify this user?' : 'Are you sure you want to unverify this user?'} confirmLabel={verifyTarget?.decision === 'verified' ? 'Verify' : 'Unverify'} destructive={verifyTarget?.decision !== 'verified'} loading={decide.isPending} onConfirm={() => decide.mutate({ id: verifyTarget.u._id, decision: verifyTarget.decision }, { onSuccess: () => setVerifyTarget(null) })} />
      <Modal open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} title="Delete buyer" size="sm"
        footer={<><Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting._id)}>Delete</Button></>}>
        <p className="text-sm text-muted">Are you sure you want to delete <span className="font-semibold text-ink">{deleting?.name}</span>? This action cannot be undone.</p>
      </Modal>
    </>
  )
}

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-line bg-canvas/40 px-3 py-2">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        <div className="mt-0.5 text-sm font-medium text-ink">{value ?? '—'}</div>
      </div>
    </div>
  )
}
