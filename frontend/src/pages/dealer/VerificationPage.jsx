import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Upload, FileText, Trash2, BadgeCheck, AlertCircle, CheckCircle2, Landmark, ShieldCheck, Info } from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import { Input, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { DOCUMENT_TYPES } from '../../lib/constants'
import { formatDate } from '../../lib/utils'

export default function VerificationPage() {
  const queryClient = useQueryClient()
  const [docType, setDocType] = useState('business_registration')
  const [file, setFile] = useState(null)
  const { data, isLoading } = useQuery({ queryKey: ['dealer', 'profile'], queryFn: () => api.get('/dealers/profile/me') })
  const dealer = data?.data?.dealer
  const { register, handleSubmit, reset } = useForm()
  const { data: advanceData } = useQuery({ queryKey: ['dealer', 'advance-settings'], queryFn: () => api.get('/dealers/advance-settings') })
  const advance = advanceData?.data?.config
  const { register: registerAdvance, handleSubmit: handleAdvanceSubmit, reset: resetAdvance, watch } = useForm()
  const advanceEnabled = watch('enabled')

  useEffect(() => {
    if (dealer) {
      reset({
        businessName: dealer.businessName, businessType: dealer.businessType, gstin: dealer.gstin, phone: dealer.phone,
        line1: dealer.address?.line1, line2: dealer.address?.line2, city: dealer.address?.city, state: dealer.address?.state,
        pincode: dealer.address?.pincode, description: dealer.description, website: dealer.website,
        serviceAreas: (dealer.serviceAreas || []).join(', '), yearsInBusiness: dealer.yearsInBusiness,
      })
    }
  }, [dealer, reset])

  useEffect(() => {
    if (advance) {
      resetAdvance({
        enabled: advance.enabled,
        percent: advance.percent === null ? '' : advance.percent,
        bankName: advance.bank?.bankName || '',
        accountHolderName: advance.bank?.accountHolderName || '',
        accountNumber: advance.bank?.accountNumber || '',
        iban: advance.bank?.iban || '',
        paymentInstructions: advance.bank?.paymentInstructions || '',
      })
    }
  }, [advance, resetAdvance])

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['dealer', 'profile'] })
    queryClient.invalidateQueries({ queryKey: ['dealer', 'advance-settings'] })
  }
  const save = useMutation({
    mutationFn: (values) => api.patch('/dealers/profile', values),
    onSuccess: () => { toast.success('Business profile saved'); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save'),
  })
  const saveAdvance = useMutation({
    mutationFn: (values) => api.patch('/dealers/advance-settings', {
      enabled: Boolean(values.enabled),
      percent: values.percent === '' || values.percent === undefined || values.percent === null ? null : Number(values.percent),
      bankName: values.bankName || '',
      accountHolderName: values.accountHolderName || '',
      accountNumber: values.accountNumber || '',
      iban: values.iban || '',
      paymentInstructions: values.paymentInstructions || '',
    }),
    onSuccess: () => { toast.success('Advance payment settings saved'); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save advance settings'),
  })
  const upload = useMutation({
    mutationFn: () => { const f = new FormData(); f.append('file', file); f.append('type', docType); return api.post('/dealers/documents', f, { headers: { 'Content-Type': 'multipart/form-data' } }) },
    onSuccess: () => { toast.success('Document uploaded'); setFile(null); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Upload failed'),
  })
  const remove = useMutation({ mutationFn: (id) => api.delete(`/dealers/documents/${id}`), onSuccess: refresh })
  const submit = useMutation({
    mutationFn: () => api.post('/dealers/verification/submit'),
    onSuccess: () => { toast.success('Verification submitted'); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not submit'),
  })

  if (isLoading) return <LoadingState />

  return (
    <div>
      <PageHeader eyebrow="Trust & compliance" title="Dealer verification" description="Complete your business profile and upload documents so our team can verify your dealership."
        actions={<StatusBadge status={dealer?.verificationStatus} />} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Business profile" subtitle="This information is shown to buyers" />
            <CardBody>
              <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                <Input label="Business name" {...register('businessName')} placeholder="Enter your business name" />
                <Input label="GSTIN" {...register('gstin')} placeholder="Enter GSTIN" />
                <Input label="Phone" {...register('phone')} placeholder="Enter your phone number" />
                <Input label="Website" {...register('website')} placeholder="Enter website URL" />
                <Input label="Address line 1" {...register('line1')} placeholder="Enter address line 1" />
                <Input label="Address line 2" {...register('line2')} placeholder="Enter address line 2" />
                <Input label="City" {...register('city')} placeholder="Enter your city" />
                <Input label="State" {...register('state')} placeholder="Enter your state" />
                <Input label="PIN code" {...register('pincode')} placeholder="Enter PIN code" />
                <Input label="Years in business" type="number" {...register('yearsInBusiness')} placeholder="Enter years in business" />
                <Input label="Service areas (comma separated)" {...register('serviceAreas')} placeholder="Enter service areas" />
                <div className="sm:col-span-2"><Textarea label="Description" rows={3} {...register('description')} placeholder="Enter a description" /></div>
                <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Save business profile</Button></div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Advance payment settings" subtitle="Configure the advance invoice issued to each buyer" action={<Landmark className="h-4 w-4 text-muted" />} />
            <CardBody>
              <div className="mb-5 space-y-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-canvas/50 p-3">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#c8a24a]" {...registerAdvance('enabled')} />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-ink">Enable advance payments</span>
                    <span className="mt-0.5 block text-[11px] text-muted">Allow this dealership to issue advance payment invoices. Bank details are required.</span>
                  </span>
                </label>
                <div className="flex flex-wrap items-start gap-2 rounded-xl border border-line p-3 text-[11px] leading-relaxed text-muted">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <span>
                    Platform default: <b className="text-ink">{advance?.admin?.defaultPercent ?? '—'}%</b> · Maximum allowed:{' '}
                    <b className="text-ink">{advance?.admin?.maxPercent ?? '—'}%</b>. Leave the percentage blank to use the platform default.
                  </span>
                </div>
                {advance && !advance.admin?.featureEnabled && (
                  <div className="flex items-start gap-2 rounded-xl border border-warning/20 bg-warning/5 p-3 text-[11px] font-medium text-warning">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    Advance payments are currently disabled by the administrator. You can save your details, but invoices cannot be generated until the feature is enabled.
                  </div>
                )}
              </div>

              <form onSubmit={handleAdvanceSubmit((v) => saveAdvance.mutate(v))} className="grid gap-4 sm:grid-cols-2">
                <Input label="Advance percentage (%)" type="number" min="0.01" max={advance?.admin?.maxPercent || 100} step="0.5" {...registerAdvance('percent')} placeholder={`Default ${advance?.admin?.defaultPercent ?? 2}%`} hint="Must not exceed the admin limit" />
                <div className="sm:col-span-2">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Bank / payment details</p>
                  <p className="text-[11px] text-muted">These details are private and are copied onto each invoice snapshot.</p>
                </div>
                <Input label="Bank name" {...registerAdvance('bankName')} placeholder="e.g. HBL" />
                <Input label="Account holder name" {...registerAdvance('accountHolderName')} placeholder="e.g. City Motors" />
                <Input label="Account number" {...registerAdvance('accountNumber')} placeholder="e.g. 0123456789" />
                <Input label="IBAN (optional)" {...registerAdvance('iban')} placeholder="e.g. PK36 HBLB 0000 0000 0000 0000" />
                <div className="sm:col-span-2">
                  <Textarea label="Payment instructions (optional)" rows={2} {...registerAdvance('paymentInstructions')} placeholder="e.g. Transfer via bank transfer and quote the invoice number as reference" />
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-[11px] text-muted">
                    {advanceEnabled ? 'Bank name, holder and account number are required.' : 'Enable the feature to issue invoices.'}
                  </p>
                  <Button type="submit" variant="accent" loading={saveAdvance.isPending}>Save advance settings</Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Verification documents" subtitle="Upload registration, GST, license or showroom proof" />
            <CardBody>
              <div className="rounded-2xl border border-dashed border-line bg-canvas/60 p-5 text-center">
                <Upload className="mx-auto h-6 w-6 text-muted" />
                <div className="mx-auto mt-3 max-w-xs text-left">
                  <select className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs" value={docType} onChange={(e) => setDocType(e.target.value)}>
                    {DOCUMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <input type="file" accept="image/*,.pdf" className="mt-3 block w-full text-xs" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                </div>
                {file && <p className="mt-2 text-xs font-semibold text-accent-dark">{file.name}</p>}
                <Button className="mt-3" disabled={!file} loading={upload.isPending} onClick={() => upload.mutate()}>Upload document</Button>
              </div>
              <div className="mt-4 space-y-2">
                {(dealer?.documents || []).map((d) => (
                  <div key={d._id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <FileText className="h-5 w-5 text-muted" />
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold capitalize text-ink">{d.type.replace(/_/g, ' ')}</p><p className="text-[10px] text-muted">{d.originalName} · {formatDate(d.uploadedAt)}</p></div>
                    <a href={d.url} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-accent-dark hover:underline">View</a>
                    <button onClick={() => remove.mutate(d._id)} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
                {!dealer?.documents?.length && <p className="text-xs text-muted">No documents uploaded yet.</p>}
              </div>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card>
            <CardBody>
              <div className="flex items-center gap-2"><BadgeCheck className="h-5 w-5 text-accent-dark" /><p className="text-sm font-bold text-ink">Verification status</p></div>
              <p className="mt-3 text-xs capitalize text-muted">Current status: <span className="font-bold text-ink">{dealer?.verificationStatus}</span></p>
              {dealer?.rejectionReason && <div className="mt-3 flex gap-2 rounded-xl bg-danger/5 p-3 text-xs text-danger"><AlertCircle className="h-4 w-4 shrink-0" />{dealer.rejectionReason}</div>}
              {dealer?.reviewedAt && <p className="mt-3 text-[11px] text-muted">Reviewed {formatDate(dealer.reviewedAt)}</p>}
              <Button className="mt-5 w-full" variant="accent" loading={submit.isPending} disabled={!dealer?.documents?.length} onClick={() => submit.mutate()}><CheckCircle2 className="h-4 w-4" /> Submit for verification</Button>
              <p className="mt-2 text-[11px] leading-relaxed text-muted">Submitting locks your profile for review. If approved, you can immediately quote on eligible groups.</p>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  )
}
