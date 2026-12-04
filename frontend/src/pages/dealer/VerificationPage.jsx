import { forwardRef, useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import {
  BadgeCheck, Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, FileCheck2, FileText,
  Info, Landmark, LockKeyhole, RotateCcw, Save, Send, ShieldCheck, Sparkles, Trash2, Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader, Progress } from '../../components/ui/Misc'
import { StatusBadge } from '../../components/ui/Badge'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { DOCUMENT_TYPES } from '../../lib/constants'
import { cn, formatDate, formatDateTime } from '../../lib/utils'

const BUSINESS_TYPES = [
  'Authorized Dealer', 'Independent Dealer', 'Dealership Group', 'Multi-brand Dealer',
  'Individual dealership', 'Partnership', 'Private limited company', 'Sole proprietorship',
]

const phoneRule = z.string().trim().min(7, 'Enter a valid phone number').max(20).regex(/^[0-9+\-()\s]+$/, 'Use digits, spaces, +, - or brackets only')
const cnicRule = z.string().trim().regex(/^(?:\d{5}-\d{7}-\d{1}|\d{13})$/, 'CNIC must look like 12345-1234567-1')
const listRule = (label, required) => z.string().trim().max(500).refine(
  (v) => (required ? v.split(',').some((s) => s.trim()) : !v || v.split(',').some((s) => s.trim())),
  `Enter at least one ${label}`
)

const SECTION_SCHEMAS = {
  identity: z.object({
    legalName: z.string().trim().min(2, 'Legal business name is required').max(140),
    displayName: z.string().trim().min(2, 'Public dealership name is required').max(140),
    businessType: z.enum(BUSINESS_TYPES),
    registrationType: z.string().max(60),
    registrationNumber: z.string().max(60),
    yearEstablished: z.coerce.number().int().min(1800, 'Enter a valid year').max(2100),
    phone: phoneRule,
    email: z.string().trim().email('Enter a valid business email'),
    website: z.string().trim().max(200).refine((v) => !v || /^https?:\/\//i.test(v), 'Start with https://'),
  }),
  representative: z.object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    designation: z.string().trim().min(2, 'Designation is required').max(80),
    cnic: cnicRule,
    contactNumber: phoneRule,
    email: z.string().trim().email('Enter a valid email address'),
  }),
  address: z.object({
    line1: z.string().trim().min(3, 'Address line 1 is required').max(200),
    line2: z.string().max(200),
    city: z.string().trim().min(1, 'City is required').max(80),
    state: z.string().trim().min(1, 'State / province is required').max(80),
    postalCode: z.string().trim().min(3, 'Postal code is required').max(10),
    country: z.string().trim().min(2).max(60),
    serviceAreas: listRule('service area', false),
    showroomInfo: z.string().max(500),
  }),
  operations: z.object({
    description: z.string().trim().min(20, 'Describe your dealership in at least 20 characters').max(2000),
    yearsInBusiness: z.coerce.number().int().min(0).max(150),
    dealershipType: z.string().trim().min(2, 'Dealership type is required').max(80),
    specialization: z.string().trim().min(2, 'Specialization is required').max(200),
    vehicleCategories: listRule('vehicle category', true),
    brands: listRule('brand', true),
    serviceAreas: listRule('service area', false),
    showroomInfo: z.string().max(500),
    operatingHours: z.string().max(200),
  }),
}

const STAGES = [
  { id: 'identity', label: 'Business identity', hint: 'Legal and public dealership details' },
  { id: 'representative', label: 'Representative', hint: 'Owner / authorized person' },
  { id: 'address', label: 'Business address', hint: 'Physical location and service areas' },
  { id: 'operations', label: 'Operations', hint: 'Dealership profile and presence' },
  { id: 'review', label: 'Review & submit', hint: 'Check everything before sending' },
]

const LOCKED_STATUSES = ['submitted', 'under_review', 'verified']
const FIELD_LABELS = {
  legalName: 'Legal business name', displayName: 'Public dealership name', businessType: 'Business type',
  registrationType: 'Registration type', registrationNumber: 'Registration number', yearEstablished: 'Year established',
  phone: 'Business phone', email: 'Business email', website: 'Website', fullName: 'Full name',
  designation: 'Designation', cnic: 'CNIC', contactNumber: 'Contact number', line1: 'Address line 1',
  line2: 'Address line 2', city: 'City', state: 'State / province', postalCode: 'Postal code',
  country: 'Country', serviceAreas: 'Service areas', showroomInfo: 'Showroom / business location',
  description: 'Dealership description', yearsInBusiness: 'Years in business', dealershipType: 'Dealership type',
  specialization: 'Specialization', vehicleCategories: 'Vehicle categories', brands: 'Brands dealt in',
  operatingHours: 'Operating hours',
}

const DEFAULTS = {
  identity: { legalName: '', displayName: '', businessType: 'Authorized Dealer', registrationType: '', registrationNumber: '', yearEstablished: '', phone: '', email: '', website: '' },
  representative: { fullName: '', designation: '', cnic: '', contactNumber: '', email: '' },
  address: { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'Pakistan', serviceAreas: '', showroomInfo: '' },
  operations: { description: '', yearsInBusiness: '', dealershipType: '', specialization: '', vehicleCategories: '', brands: '', serviceAreas: '', showroomInfo: '', operatingHours: '' },
}

function defaultsFrom(verification, user) {
  if (!verification) return DEFAULTS
  const s = verification.sections || {}
  return {
    identity: {
      ...DEFAULTS.identity, ...s.identity,
      legalName: s.identity?.legalName || user?.name || '',
      displayName: s.identity?.displayName || '',
      yearEstablished: s.identity?.yearEstablished ?? '',
      phone: s.identity?.phone || user?.phone || '',
      email: s.identity?.email || user?.email || '',
    },
    representative: { ...DEFAULTS.representative, ...s.representative },
    address: { ...DEFAULTS.address, ...s.address },
    operations: {
      ...DEFAULTS.operations, ...s.operations,
      yearsInBusiness: s.operations?.yearsInBusiness ?? '',
    },
  }
}

const Field = forwardRef(function Field({ name, label, errors, hint, ...props }, ref) {
  const message = errors?.[messageFor(name)]?.message
  return <Input ref={ref} name={name} label={label} hint={hint} error={message} {...props} />
})

function messageFor(path) {
  return path.split('.').pop()
}

export default function VerificationPage() {
  const queryClient = useQueryClient()
  const [step, setStep] = useState(0)
  const [confirmAccurate, setConfirmAccurate] = useState(false)
  const loaded = useRef(null)
  const { register, handleSubmit, reset, getValues, setError, clearErrors, watch, formState: { errors } } = useForm({
    defaultValues: DEFAULTS,
    mode: 'onBlur',
  })

  const { data, isLoading } = useQuery({
    queryKey: ['dealer', 'verification'],
    queryFn: () => api.get('/dealers/verification'),
  })
  const verification = data?.data?.verification
  const userQuery = useQuery({ queryKey: ['auth', 'me'], queryFn: () => api.get('/auth/me'), staleTime: Infinity })
  const user = userQuery.data?.data?.user
  const status = verification?.status || 'not_started'
  const locked = LOCKED_STATUSES.includes(status)
  const completions = verification?.completion?.completed || 0

  // Billing Evidence: advance-payment configuration and document management.
  // These use their own form instance so they do not interfere with the
  // information-based verification stages above.
  const [docType, setDocType] = useState('business_registration')
  const [file, setFile] = useState(null)
  const { data: profileData } = useQuery({ queryKey: ['dealer', 'profile'], queryFn: () => api.get('/dealers/profile/me') })
  const dealer = profileData?.data?.dealer
  const { data: advanceData } = useQuery({ queryKey: ['dealer', 'advance-settings'], queryFn: () => api.get('/dealers/advance-settings') })
  const advance = advanceData?.data?.config
  const { register: registerAdvance, handleSubmit: handleAdvanceSubmit, reset: resetAdvance, watch: watchAdvance } = useForm()
  const advanceEnabled = watchAdvance('enabled')

  useEffect(() => {
    if (verification && loaded.current !== verification._id) {
      loaded.current = verification._id
      reset(defaultsFrom(verification, user))
      if (['submitted', 'under_review', 'verified'].includes(status)) setStep(4)
    }
  }, [verification, user, status, reset])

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
    queryClient.invalidateQueries({ queryKey: ['dealer', 'verification'] })
    queryClient.invalidateQueries({ queryKey: ['dealer', 'profile'] })
    queryClient.invalidateQueries({ queryKey: ['dealer', 'advance-settings'] })
  }

  const saveSection = useMutation({
    mutationFn: ({ section, values }) => api.patch(`/dealers/verification/sections/${section}`, { section, data: values }),
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save this section'),
  })
  const submitApplication = useMutation({
    mutationFn: (confirm) => api.post('/dealers/verification/submit', { confirmAccurate: confirm }),
    onSuccess: () => {
      toast.success('Verification application submitted')
      setStep(4)
      refresh()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not submit your application'),
  })

  // Billing Evidence mutations (advance settings + documents).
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
    mutationFn: () => {
      const f = new FormData()
      f.append('file', file)
      f.append('type', docType)
      return api.post('/dealers/documents', f, { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: () => { toast.success('Document uploaded'); setFile(null); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Upload failed'),
  })
  const remove = useMutation({ mutationFn: (id) => api.delete(`/dealers/documents/${id}`), onSuccess: refresh })

  function validateSection(section, values) {
    const result = SECTION_SCHEMAS[section].safeParse(values)
    clearErrors(section)
    if (!result.success) {
      result.error.issues.forEach((issue) => {
        const field = issue.path.join('.')
        if (field) setError(`${section}.${field}`, { type: 'validate', message: issue.message })
      })
      toast.error('Please correct the highlighted fields')
      return false
    }
    return true
  }

  async function saveCurrentSection() {
    const section = STAGES[step].id
    if (section === 'review') return true
    const values = getValues(section)
    if (!validateSection(section, values)) return false
    await saveSection.mutateAsync({ section, values })
    toast.success('Progress saved')
    refresh()
    return true
  }

  async function continueToNext() {
    if (await saveCurrentSection()) setStep((s) => Math.min(4, s + 1))
  }

  async function submitAll() {
    if (!confirmAccurate) {
      toast.error('Please confirm the information is accurate')
      return
    }
    try {
      for (const section of ['identity', 'representative', 'address', 'operations']) {
        const values = getValues(section)
        if (!validateSection(section, values)) { setStep(['identity', 'representative', 'address', 'operations'].indexOf(section)); return }
        await saveSection.mutateAsync({ section, values })
      }
      await submitApplication.mutateAsync(true)
      refresh()
    } catch (_e) {
      // Toast handled by the mutations.
    }
  }

  const goTo = (index) => setStep(index)
  const busy = saveSection.isPending || submitApplication.isPending
  const current = STAGES[step]
  const missing = verification?.completion?.missing || []
  const history = [...(verification?.history || [])].reverse()
  const feedback = verification?.feedback

  if (isLoading) return <LoadingState />

  return (
    <div>
      <PageHeader
        eyebrow="Trust & verification"
        title="Dealer verification"
        description="Complete the five stages below. Your progress is saved as you go and an administrator reviews every submitted application."
        actions={<StatusBadge status={status} />}
      />

      {(status === 'action_required' || status === 'rejected') && feedback?.message && (
        <div className="mb-5 flex gap-3 rounded-2xl border border-warning/30 bg-warning/5 p-4">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <p className="text-sm font-bold text-ink">
              {status === 'rejected' ? 'Application not approved' : 'Administrator feedback'}
            </p>
            <p className="mt-1 text-sm text-ink-soft">{feedback.message}</p>
            {feedback.section && <p className="mt-1 text-xs font-semibold text-accent-dark">Affected section: {STAGES.find((s) => s.id === feedback.section)?.label || feedback.section}</p>}
            <p className="mt-2 text-xs text-muted">Update the details and submit again. Your previous submission remains in the activity timeline.</p>
          </div>
        </div>
      )}

      {status === 'submitted' && (
        <div className="mb-5 flex gap-3 rounded-2xl border border-success/30 bg-success/5 p-4">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" />
          <div>
            <p className="text-sm font-bold text-ink">Application submitted successfully</p>
            <p className="mt-1 text-xs text-muted">
              Submitted {formatDateTime(verification?.submissions?.at(-1)?.submittedAt || verification?.updatedAt)}.
              Our team will review your information. You will be notified when a decision is made — no documents are required at this stage.
            </p>
          </div>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          {/* Billing Evidence: dealer advance-payment configuration. */}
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

          {/* Billing Evidence: dealer document upload / listing (legacy document endpoints). */}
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

          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-ink">Verification progress</p>
                  <p className="text-xs text-muted">{completions} of 4 information sections complete</p>
                </div>
                <span className="text-xs font-bold text-accent-dark">{verification?.completion?.percent || 0}%</span>
              </div>
              <Progress value={verification?.completion?.percent || 0} className="mt-3" />
              <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
                {STAGES.map((stage, index) => {
                  const done = stage.id !== 'review' && (verification?.completedSections || []).includes(stage.id)
                  const active = index === step
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => goTo(index)}
                      className={cn(
                        'flex min-w-[150px] flex-1 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                        active ? 'border-accent bg-accent/10' : 'border-line bg-surface hover:border-ink/20'
                      )}
                    >
                      <span className={cn(
                        'grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                        done ? 'bg-success text-white' : active ? 'bg-ink text-white' : 'bg-canvas text-muted'
                      )}>
                        {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-semibold text-ink">{stage.label}</span>
                        <span className="block truncate text-[10px] text-muted">{stage.hint}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <CardBody>
              <form onSubmit={handleSubmit(() => {})} className="space-y-5">
                {step === 0 && (
                  <StageShell title="Business identity" description="Legal details and the name buyers will see. Registration details are optional at this stage.">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field name="identity.legalName" label="Legal business name *" {...register('identity.legalName')} errors={errors.identity} placeholder="e.g. Hashoo Motors (Pvt) Ltd" disabled={locked} />
                      <Field name="identity.displayName" label="Public dealership name *" {...register('identity.displayName')} errors={errors.identity} placeholder="e.g. Hashoo Motors" disabled={locked} />
                      <Select label="Business type *" {...register('identity.businessType')} error={errors.identity?.businessType?.message} disabled={locked}>
                        {BUSINESS_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                      </Select>
                      <Select label="Registration type" {...register('identity.registrationType')} error={errors.identity?.registrationType?.message} disabled={locked}>
                        <option value="">Not registered</option>
                        <option value="NTN">NTN registered</option>
                        <option value="STRN">STRN registered</option>
                        <option value="Company registration">Company registration</option>
                        <option value="Other">Other</option>
                      </Select>
                      <Field name="identity.registrationNumber" label="Registration / NTN number" {...register('identity.registrationNumber')} errors={errors.identity} placeholder="Optional" disabled={locked} />
                      <Field name="identity.yearEstablished" label="Year established *" type="number" {...register('identity.yearEstablished')} errors={errors.identity} placeholder="e.g. 2015" disabled={locked} />
                      <Field name="identity.phone" label="Primary business phone *" {...register('identity.phone')} errors={errors.identity} placeholder="0300 1234567" disabled={locked} />
                      <Field name="identity.email" label="Official business email *" type="email" {...register('identity.email')} errors={errors.identity} placeholder="sales@dealership.pk" disabled={locked} />
                      <div className="sm:col-span-2"><Field name="identity.website" label="Website" {...register('identity.website')} errors={errors.identity} placeholder="https://your-dealership.pk" hint="Optional — starts with https://" disabled={locked} /></div>
                    </div>
                  </StageShell>
                )}

                {step === 1 && (
                  <StageShell title="Owner / authorized representative" description="The person responsible for this dealership. These details are used only for verification and are never shown to buyers.">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field name="representative.fullName" label="Full name *" {...register('representative.fullName')} errors={errors.representative} placeholder="Full legal name" disabled={locked} />
                      <Select label="Designation *" {...register('representative.designation')} error={errors.representative?.designation?.message} disabled={locked}>
                        <option value="">Select designation</option>
                        <option>Owner</option><option>Managing Director</option><option>Authorized Representative</option>
                        <option>CEO</option><option>General Manager</option><option>Partner</option>
                      </Select>
                      <Field
                        name="representative.cnic" label="CNIC number *" {...register('representative.cnic', {
                          onChange: (e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 13)
                            const formatted = digits.length > 12
                              ? `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`
                              : digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits
                            e.target.value = formatted
                          },
                        })}
                        errors={errors.representative} placeholder="12345-1234567-1" hint="Private — stored only for verification" disabled={locked}
                      />
                      <Field name="representative.contactNumber" label="Contact number *" {...register('representative.contactNumber')} errors={errors.representative} placeholder="0300 1234567" disabled={locked} />
                      <div className="sm:col-span-2"><Field name="representative.email" label="Email address *" type="email" {...register('representative.email')} errors={errors.representative} placeholder="owner@dealership.pk" disabled={locked} /></div>
                    </div>
                    <p className="mt-4 text-xs text-muted">Representative information is private and will not appear on your public dealership profile.</p>
                  </StageShell>
                )}

                {step === 2 && (
                  <StageShell title="Business address verification" description="Where your dealership physically operates. This appears on your public profile once verified.">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2"><Field name="address.line1" label="Address line 1 *" {...register('address.line1')} errors={errors.address} placeholder="Street address, building" disabled={locked} /></div>
                      <div className="sm:col-span-2"><Field name="address.line2" label="Address line 2" {...register('address.line2')} errors={errors.address} placeholder="Optional" disabled={locked} /></div>
                      <Field name="address.city" label="City *" {...register('address.city')} errors={errors.address} placeholder="e.g. Lahore" disabled={locked} />
                      <Field name="address.state" label="State / province *" {...register('address.state')} errors={errors.address} placeholder="e.g. Punjab" disabled={locked} />
                      <Field name="address.postalCode" label="Postal code *" {...register('address.postalCode')} errors={errors.address} placeholder="e.g. 54000" disabled={locked} />
                      <Field name="address.country" label="Country *" {...register('address.country')} errors={errors.address} disabled={locked} />
                      <div className="sm:col-span-2"><Field name="address.serviceAreas" label="Service areas" {...register('address.serviceAreas')} errors={errors.address} placeholder="Lahore, Gujranwala, Sheikhupura" hint="Comma separated" disabled={locked} /></div>
                      <div className="sm:col-span-2"><Textarea label="Showroom / business location" rows={2} {...register('address.showroomInfo')} error={errors.address?.showroomInfo?.message} placeholder="Describe your showroom location and facilities" disabled={locked} /></div>
                    </div>
                  </StageShell>
                )}

                {step === 3 && (
                  <StageShell title="Dealership operations & profile" description="This information establishes your business presence and contributes to your public dealership profile.">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <Textarea label="Dealership description *" rows={4} {...register('operations.description')} error={errors.operations?.description?.message} placeholder="Tell buyers about your dealership, history and services (at least 20 characters)" disabled={locked} />
                      </div>
                      <Field name="operations.yearsInBusiness" label="Years in business *" type="number" {...register('operations.yearsInBusiness')} errors={errors.operations} placeholder="e.g. 8" disabled={locked} />
                      <Field name="operations.dealershipType" label="Dealership type *" {...register('operations.dealershipType')} errors={errors.operations} placeholder="e.g. Multi-brand showroom" disabled={locked} />
                      <Field name="operations.specialization" label="Specialization *" {...register('operations.specialization')} errors={errors.operations} placeholder="e.g. Japanese sedans and SUVs" disabled={locked} />
                      <Field name="operations.operatingHours" label="Operating hours" {...register('operations.operatingHours')} errors={errors.operations} placeholder="Mon–Sat, 10:00–19:00" disabled={locked} />
                      <div className="sm:col-span-2"><Field name="operations.vehicleCategories" label="Vehicle categories handled *" {...register('operations.vehicleCategories')} errors={errors.operations} placeholder="Sedans, SUVs, Hatchbacks" hint="Comma separated" disabled={locked} /></div>
                      <div className="sm:col-span-2"><Field name="operations.brands" label="Brands dealt in *" {...register('operations.brands')} errors={errors.operations} placeholder="Toyota, Honda, Hyundai" hint="Comma separated" disabled={locked} /></div>
                      <div className="sm:col-span-2"><Field name="operations.serviceAreas" label="Service areas" {...register('operations.serviceAreas')} errors={errors.operations} placeholder="Lahore, Karachi" hint="Comma separated" disabled={locked} /></div>
                      <div className="sm:col-span-2"><Textarea label="Showroom information" rows={2} {...register('operations.showroomInfo')} error={errors.operations?.showroomInfo?.message} placeholder="Showroom size, facilities, test drive availability" disabled={locked} /></div>
                    </div>
                    <p className="mt-4 text-xs text-muted">Private verification details (such as CNIC) are never copied into this public profile.</p>
                  </StageShell>
                )}

                {step === 4 && (
                  <StageShell title="Review & submit" description="Review every section below. Use Edit to return to any stage before submitting.">
                    {locked ? (
                      <div className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-canvas/60 px-4 py-3 text-xs text-muted">
                        <LockKeyhole className="h-4 w-4" /> This application is locked while it is being reviewed.
                      </div>
                    ) : missing.length ? (
                      <div className="mb-4 rounded-xl border border-warning/30 bg-warning/5 p-4 text-xs text-ink-soft">
                        <p className="font-bold text-ink">Some required information is still missing</p>
                        <ul className="mt-2 list-inside list-disc space-y-1">
                          {missing.map((m) => <li key={m.section}>{STAGES.find((s) => s.id === m.section)?.label || m.section}: {m.fields.join(', ') || 'complete this section'}</li>)}
                        </ul>
                      </div>
                    ) : (
                      <div className="mb-4 flex items-center gap-2 rounded-xl border border-success/30 bg-success/5 px-4 py-3 text-xs text-success">
                        <ShieldCheck className="h-4 w-4" /> All required information is complete.
                      </div>
                    )}

                    <div className="space-y-3">
                      {STAGES.slice(0, 4).map((stage, index) => (
                        <div key={stage.id} className="rounded-xl border border-line bg-canvas/40">
                          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-[10px] font-bold text-white">{index + 1}</span>
                              <p className="text-xs font-bold text-ink">{stage.label}</p>
                              {(verification?.completedSections || []).includes(stage.id) && <Check className="h-3.5 w-3.5 text-success" />}
                            </div>
                            {!locked && <button type="button" onClick={() => goTo(index)} className="text-[11px] font-semibold text-accent-dark hover:underline">Edit</button>}
                          </div>
                          <dl className="grid gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-2">
                            {Object.entries(watch(stage.id) || {}).map(([key, value]) => (
                              <div key={key} className="min-w-0">
                                <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted">{FIELD_LABELS[key] || key}</dt>
                                <dd className="truncate text-xs font-medium text-ink">{value === '' || value === undefined || value === null ? '—' : String(value)}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>

                    {!locked && (
                      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-4 text-xs text-ink-soft">
                        <input type="checkbox" checked={confirmAccurate} onChange={(e) => setConfirmAccurate(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c8a24a]" />
                        <span>I confirm that the information provided is accurate and I am authorized to submit it on behalf of this dealership.</span>
                      </label>
                    )}
                  </StageShell>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <Button variant="outline" disabled={step === 0 || busy} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </Button>
                  <div className="flex flex-wrap gap-2">
                    {!locked && current.id !== 'review' && (
                      <Button variant="ghost" loading={saveSection.isPending} onClick={saveCurrentSection}>
                        <Save className="h-4 w-4" /> Save progress
                      </Button>
                    )}
                    {!locked && current.id !== 'review' && (
                      <Button variant="accent" loading={saveSection.isPending} onClick={continueToNext}>
                        Continue <ChevronRight className="h-4 w-4" />
                      </Button>
                    )}
                    {current.id === 'review' && !locked && (
                      <Button variant="accent" loading={submitApplication.isPending} onClick={submitAll}>
                        <Send className="h-4 w-4" /> {['rejected', 'action_required'].includes(status) ? 'Resubmit application' : 'Submit application'}
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card>
            <CardHeader title="Status overview" subtitle="Live verification state" />
            <CardBody className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/60 p-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent-dark"><BadgeCheck className="h-5 w-5" /></span>
                <div>
                  <StatusBadge status={status} />
                  <p className="mt-1 text-[11px] text-muted">Revision {verification?.revision || 0} · {completions}/4 sections</p>
                </div>
              </div>

              {status === 'not_started' && (
                <div>
                  <p className="text-xs font-semibold text-ink">Ready to begin?</p>
                  <p className="mt-1 text-xs text-muted">Complete the five stages and submit. No legal document uploads are required in this phase.</p>
                  <Button className="mt-3 w-full" variant="accent" onClick={() => setStep(0)}><Sparkles className="h-4 w-4" /> Begin verification</Button>
                </div>
              )}
              {status === 'verified' && (
                <div className="rounded-xl border border-success/30 bg-success/5 p-3 text-xs text-success">
                  Verified on {formatDateTime(verification?.review?.decidedAt)}. Restricted dealership activities are unlocked.
                </div>
              )}
              {['submitted', 'under_review'].includes(status) && (
                <p className="text-xs text-muted">Your application is with our review team. We will notify you once a decision is recorded.</p>
              )}

              <div className="border-t border-line pt-4">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted">Activity timeline</p>
                {history.length ? (
                  <ol className="space-y-3">
                    {history.slice(0, 8).map((event, i) => (
                      <li key={`${event.at}-${i}`} className="flex gap-3">
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold capitalize text-ink">{event.action.replace(/_/g, ' ')}</p>
                          <p className="text-[10px] text-muted">{formatDateTime(event.at)}{event.actorRole === 'admin' ? ' · Administrator' : ''}</p>
                          {event.message && <p className="mt-0.5 line-clamp-2 text-[10px] text-ink-soft">{event.message}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-xs text-muted">No activity yet.</p>}
              </div>

              {verification?.review?.startedAt && (
                <div className="flex items-center gap-2 border-t border-line pt-3 text-[11px] text-muted">
                  <Clock3 className="h-3.5 w-3.5" /> Review started {formatDateTime(verification.review.startedAt)}
                </div>
              )}
              {status !== 'verified' && (
                <div className="flex items-start gap-2 border-t border-line pt-3 text-[11px] text-muted">
                  <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Verification is information-based. Documents, if any, are handled separately and are not required here.</span>
                </div>
              )}
              {(status === 'action_required' || status === 'rejected') && (
                <button type="button" onClick={() => setStep(feedback?.section ? Math.max(0, STAGES.findIndex((s) => s.id === feedback.section)) : 0)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas">
                  <RotateCcw className="h-3.5 w-3.5" /> Correct information
                </button>
              )}
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function StageShell({ title, description, children }) {
  return (
    <section>
      <div className="mb-4">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      {children}
    </section>
  )
}
