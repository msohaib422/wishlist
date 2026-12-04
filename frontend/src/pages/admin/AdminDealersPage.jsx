import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Eye, BadgeCheck, XCircle, Trash2, User, Phone, MapPin, Calendar, ShieldCheck, ShieldX, FileText, Building2, Clock3, MessageSquareWarning } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import AdminList from './AdminList'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { Modal, ConfirmDialog } from '../../components/ui/Modal'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { formatDate } from '../../lib/utils'

export default function AdminDealersPage() {
  const queryClient = useQueryClient()
  const [viewing, setViewing] = useState(null)
  const [editing, setEditing] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [verifyTarget, setVerifyTarget] = useState(null)
  const [feedbackTarget, setFeedbackTarget] = useState(null)
  const [feedbackReason, setFeedbackReason] = useState('')
  const [feedbackSection, setFeedbackSection] = useState('')
  const { register, handleSubmit, reset } = useForm()

  const { data: applicationData } = useQuery({
    queryKey: ['admin', 'dealer-verification', viewing?._id],
    queryFn: () => api.get(`/admin/dealers/${viewing._id}/verification`),
    enabled: Boolean(viewing?._id),
  })
  const application = applicationData?.data?.verification

  const openView = (d) => setViewing(d)
  const openEdit = (d) => {
    setEditing(d)
    reset({ name: d?.user?.name || '', businessName: d?.businessName || '', phone: d?.user?.phone || '', city: d?.user?.city || '', state: d?.user?.state || '', isActive: String(d?.user?.isActive) })
  }
  const openReject = (d) => { setRejecting(d); setReason('') }

  const save = useMutation({
    mutationFn: async (values) => {
      const u = editing?.user || {}
      await api.patch(`/admin/users/${u._id}`, { name: values.name, phone: values.phone, city: values.city, state: values.state, isActive: values.isActive === 'true' })
      await api.patch(`/admin/dealers/${editing._id}`, { businessName: values.businessName })
    },
    onSuccess: () => { toast.success('Dealer updated'); setEditing(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update dealer'),
  })

  const decide = useMutation({
    mutationFn: ({ id, decision, reason, section }) => api.patch(`/admin/dealers/${id}/decision`, { decision, reason, section }),
    onSuccess: () => {
      toast.success('Verification updated')
      setRejecting(null); setFeedbackTarget(null); setReason(''); setFeedbackReason('')
      queryClient.invalidateQueries()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not update'),
  })

  const confirmReject = () => {
    if (!reason.trim()) { toast.error('Rejection reason is required'); return }
    decide.mutate({ id: rejecting._id, decision: 'rejected', reason: reason.trim() })
  }
  const openFeedback = (d) => { setFeedbackTarget(d); setFeedbackReason(''); setFeedbackSection('') }
  const confirmFeedback = () => {
    if (!feedbackReason.trim()) { toast.error('Please describe what needs correction'); return }
    decide.mutate({
      id: feedbackTarget._id,
      decision: 'action_required',
      reason: feedbackReason.trim(),
      section: feedbackSection,
    })
  }

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/admin/users/${id}`),
    onSuccess: () => { toast.success('Dealer deleted'); setDeleting(null); queryClient.invalidateQueries() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete dealer'),
  })

  const columns = [
    { key: 'business', header: 'Dealership', className: 'text-center', render: (r) => <div className="text-center"><p className="text-xs font-bold text-ink">{r.businessName}</p><p className="text-[11px] text-muted break-all">{r.user?.name} · {r.user?.email}</p></div> },
    { key: 'location', header: 'Location', className: 'text-center', render: (r) => `${r.address?.city || '—'}${r.address?.state ? `, ${r.address?.state}` : ''}` },
    { key: 'status', header: 'Status', className: 'text-center', render: (r) => <StatusBadge status={r.verificationStatus || 'unverified'} /> },
    {
      key: 'advance', header: 'Advance (%)', className: 'text-center',
      render: (r) => {
        const a = r.advancePayment
        if (!a?.enabled) return <span className="text-[11px] text-muted">Disabled</span>
        if (a.percent === null || a.percent === undefined) return <Badge tone="info">Default</Badge>
        return <span className="text-xs font-bold tabular-nums text-ink">{Number(a.percent)}%</span>
      },
    },
    { key: 'joined', header: 'Joined', className: 'text-center', render: (r) => formatDate(r.user?.createdAt || r.createdAt) },
  ]

  const v = viewing

  return (
    <>
      <AdminList eyebrow="Trust" title="Dealer management" description="Manage dealership accounts." queryKey="admin-dealers" endpoint="/admin/dealers" searchPlaceholder="Search name or email…"
        filters={[{ key: 'status', label: 'All statuses', options: [
          { value: 'verified', label: 'Verified' },
          { value: 'submitted', label: 'Submitted' },
          { value: 'under_review', label: 'Under review' },
          { value: 'action_required', label: 'Action required' },
          { value: 'rejected', label: 'Rejected' },
          { value: 'unverified', label: 'Not started' },
        ] }]}
        columns={columns} rowActionsClassName="text-center"
        rowActions={(r) => (
          <div className="flex items-center justify-center gap-1">
            <button onClick={() => openView(r)} title="View" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Eye className="h-4 w-4" /></button>
            <button onClick={() => openEdit(r)} title="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink"><Pencil className="h-4 w-4" /></button>
            <button onClick={() => setDeleting(r)} title="Delete" className="rounded-lg p-2 text-danger hover:bg-danger/10"><Trash2 className="h-4 w-4" /></button>
            {(r.verificationStatus || 'unverified') === 'verified' ? (
              <button onClick={() => setVerifyTarget({ d: r, decision: 'unverified' })} title="Revoke verification" className="rounded-lg p-2 text-danger hover:bg-danger/10"><XCircle className="h-4 w-4" /></button>
            ) : (r.verificationStatus || 'unverified') === 'rejected' ? (
              <button onClick={() => setVerifyTarget({ d: r, decision: 'verified' })} title="Verify" className="rounded-lg p-2 text-success hover:bg-success/10"><BadgeCheck className="h-4 w-4" /></button>
            ) : (
              <>
                {['submitted', 'under_review'].includes(r.verificationStatus) && (
                  <>
                    <button onClick={() => decide.mutate({ id: r._id, decision: 'under_review' })} title="Mark under review" className="rounded-lg p-2 text-info hover:bg-info/10"><Clock3 className="h-4 w-4" /></button>
                    <button onClick={() => openFeedback(r)} title="Request corrections" className="rounded-lg p-2 text-warning hover:bg-warning/10"><MessageSquareWarning className="h-4 w-4" /></button>
                  </>
                )}
                <button onClick={() => setVerifyTarget({ d: r, decision: 'verified' })} title="Verify" className="rounded-lg p-2 text-success hover:bg-success/10"><BadgeCheck className="h-4 w-4" /></button>
                <button onClick={() => openReject(r)} title="Reject" className="rounded-lg p-2 text-danger hover:bg-danger/10"><XCircle className="h-4 w-4" /></button>
              </>
            )}
          </div>
        )} />

      <Modal open={Boolean(v)} onOpenChange={() => {}} onClose={() => setViewing(null)} dismissible={false} title="Dealer Details" size="lg">
        {v && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 border-b border-line pb-4">
              {v.user?.avatar?.url ? (
                <img src={v.user.avatar.url} alt="" className="h-14 w-14 rounded-2xl object-cover ring-1 ring-line" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-lg font-bold text-white">{(v.businessName || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}</div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-bold text-ink">{v.businessName}</h3>
                <p className="truncate text-sm text-muted">{v.user?.name} · {v.user?.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={v.verificationStatus || 'unverified'} />
                  <Badge tone="ink">{v.businessType}</Badge>
                </div>
              </div>
            </div>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Business Overview</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={User} label="Person name" value={v.user?.name || 'Not provided'} />
                <InfoRow icon={Building2} label="Business name" value={v.businessName} />
                <InfoRow icon={ShieldCheck} label="Business type" value={v.businessType} />
                <InfoRow icon={FileText} label="GSTIN" value={v.gstin || 'Not provided'} />
                <InfoRow icon={Phone} label="Phone" value={v.phone || 'Not provided'} />
                <InfoRow icon={User} label="Website" value={v.website || 'Not provided'} />
                <InfoRow icon={Calendar} label="Years in business" value={v.yearsInBusiness ?? 0} />
                <InfoRow icon={FileText} label="Advance payment" value={v.advancePayment?.enabled ? (v.advancePayment?.percent == null ? 'Enabled · platform default' : `Enabled · ${v.advancePayment.percent}%`) : 'Disabled'} />
              </div>
              {v.description && (
                <div className="mt-2 rounded-xl border border-line bg-canvas/40 px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Description</p>
                  <p className="mt-0.5 text-sm font-medium text-ink">{v.description}</p>
                </div>
              )}
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Location</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={MapPin} label="Address" value={v.address?.line1 || 'Not provided'} />
                <InfoRow icon={MapPin} label="City" value={v.address?.city || 'Not provided'} />
                <InfoRow icon={MapPin} label="State" value={v.address?.state || 'Not provided'} />
                <InfoRow icon={MapPin} label="PIN code" value={v.address?.pincode || 'Not provided'} />
              </div>
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Verification application</h4>
              {application ? (
                <div className="space-y-3">
                  {Object.entries(application.sections || {}).map(([name, values]) => (
                    <div key={name} className="rounded-xl border border-line bg-canvas/40 p-3">
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-accent-dark">{name.replace(/_/g, ' ')}</p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {Object.entries(values || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([key, value]) => (
                          <p key={key} className="text-[11px] text-ink-soft"><span className="font-semibold capitalize text-muted">{key.replace(/([A-Z])/g, ' $1')}: </span>{String(value)}</p>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <InfoRow icon={Calendar} label="Submitted" value={formatDate(application.submissions?.at(-1)?.submittedAt)} />
                    <InfoRow icon={ShieldCheck} label="Revision" value={application.revision || 0} />
                  </div>
                  {application.feedback?.message && (
                    <div className="rounded-xl border border-warning/30 bg-warning/5 p-3 text-xs text-ink-soft">
                      <p className="font-bold text-ink">Latest feedback {application.feedback.section ? `· ${application.feedback.section}` : ''}</p>
                      <p className="mt-1">{application.feedback.message}</p>
                    </div>
                  )}
                  <div>
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">Activity</p>
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-line p-2 text-[11px] text-ink-soft">
                      {(application.history || []).slice().reverse().map((h, i) => (
                        <p key={`${h.at}-${i}`}><span className="font-semibold capitalize">{h.action.replace(/_/g, ' ')}</span> · {formatDate(h.at)}{h.message ? ` — ${h.message}` : ''}</p>
                      ))}
                    </div>
                  </div>
                </div>
              ) : <p className="text-xs text-muted">No application has been submitted yet.</p>}
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Uploaded Documents</h4>
              {(v.documents || []).length ? (
                <div className="space-y-2">
                  {(v.documents || []).map((d) => (
                    <a key={d._id} href={d.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas/40 px-3 py-2 text-xs text-ink hover:bg-canvas">
                      <span className="min-w-0 truncate font-semibold capitalize">{d.type.replace(/_/g, ' ')}</span>
                      <span className="shrink-0 font-semibold text-accent-dark">View ↗</span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">No documents uploaded.</p>
              )}
            </section>

            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Verification</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <InfoRow icon={ShieldCheck} label="Status" value={<StatusBadge status={v.verificationStatus || 'unverified'} />} />
                <InfoRow icon={Calendar} label="Submitted" value={formatDate(v.verificationSubmittedAt || v.createdAt)} />
                <InfoRow icon={Calendar} label="Reviewed" value={v.reviewedAt ? formatDate(v.reviewedAt) : 'Not reviewed'} />
                <InfoRow icon={ShieldX} label="Account" value={v.user?.isActive ? 'Active' : 'Inactive'} />
              </div>
              {v.verificationStatus === 'rejected' && v.rejectionReason && (
                <div className="mt-2 rounded-xl border border-danger/20 bg-danger/5 p-4">
                  <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-danger">Rejection Reason</h4>
                  <p className="text-sm text-ink">{v.rejectionReason}</p>
                </div>
              )}
            </section>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} title="Edit dealer" size="sm"
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>Save</Button></>}>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label="Person name" {...register('name')} placeholder="Enter person name" />
          <Input label="Business name" {...register('businessName')} placeholder="Enter business name" />
          <Input label="Phone" {...register('phone')} placeholder="Enter your phone number" />
          <Input label="City" {...register('city')} placeholder="Enter your city" />
          <Input label="State" {...register('state')} placeholder="Enter your state" />
          <Select label="Account status" {...register('isActive')}><option value="true">Active</option><option value="false">Inactive</option></Select>
        </form>
      </Modal>

      <Modal open={Boolean(rejecting)} onOpenChange={(v) => !v && setRejecting(null)} title="Reject dealer verification" size="sm"
        footer={<><Button variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" loading={decide.isPending} onClick={confirmReject}>Confirm Rejection</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-muted">Provide a reason for rejecting this dealer's verification request. This reason will be shared with the dealer.</p>
          <Textarea label="Rejection reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Incomplete documents" />
          {!reason.trim() && <p className="text-xs text-danger">Rejection reason is required.</p>}
        </div>
      </Modal>

      <Modal open={Boolean(feedbackTarget)} onOpenChange={(v) => !v && setFeedbackTarget(null)} title="Request corrections" size="sm"
        footer={<><Button variant="ghost" onClick={() => setFeedbackTarget(null)}>Cancel</Button><Button variant="accent" loading={decide.isPending} disabled={!feedbackReason.trim()} onClick={confirmFeedback}>Send feedback</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-muted">Describe what the dealer must correct. This feedback is shown in their Verification page and they can resubmit afterwards.</p>
          <Select label="Affected section" value={feedbackSection} onChange={(e) => setFeedbackSection(e.target.value)}>
            <option value="">All sections</option>
            <option value="identity">Business identity</option>
            <option value="representative">Representative</option>
            <option value="address">Business address</option>
            <option value="operations">Operations & profile</option>
          </Select>
          <Textarea label="Feedback *" rows={4} value={feedbackReason} onChange={(e) => setFeedbackReason(e.target.value)} placeholder="e.g. Please correct the CNIC number in the representative section" />
        </div>
      </Modal>

      <Modal open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} title="Delete dealer" size="sm"
        footer={<><Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting?.user?._id || deleting?._id)}>Delete</Button></>}>
        <p className="text-sm text-muted">Are you sure you want to delete <span className="font-semibold text-ink">{deleting?.businessName}</span>? This action cannot be undone.</p>
      </Modal>
      <ConfirmDialog open={Boolean(verifyTarget)} onOpenChange={(v) => !v && setVerifyTarget(null)} title={verifyTarget?.decision === 'verified' ? 'Verify dealer?' : 'Unverify dealer?'} description={verifyTarget?.decision === 'verified' ? 'Are you sure you want to verify this dealer?' : 'Are you sure you want to unverify this dealer?'} confirmLabel={verifyTarget?.decision === 'verified' ? 'Verify' : 'Unverify'} destructive={verifyTarget?.decision !== 'verified'} loading={decide.isPending} onConfirm={() => decide.mutate({ id: verifyTarget.d._id, decision: verifyTarget.decision }, { onSuccess: () => setVerifyTarget(null) })} />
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