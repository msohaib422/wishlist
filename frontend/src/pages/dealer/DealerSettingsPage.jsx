import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell, BellRing, CheckCircle2, Clock3, CreditCard, Globe2, Info, KeyRound, Laptop,
  Landmark, LockKeyhole, Mail, Monitor, ShieldAlert, ShieldCheck, SlidersHorizontal, Trash2, UserX,
} from 'lucide-react'
import { toast } from 'sonner'
import api from '../../lib/api'
import { PageHeader } from '../../components/ui/Misc'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { LoadingState } from '../../components/ui/States'
import { Input, Select, Textarea } from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { cn, formatDate } from '../../lib/utils'
import { useAuthStore } from '../../store/authStore'

const NOTIFICATION_GROUPS = [
  { id: 'groups', label: 'Groups & invitations', description: 'New group invitations, group status and voting updates', icon: BellRing },
  { id: 'quotations', label: 'Quotations', description: 'Quotation submissions, revisions, flags and expiry', icon: CreditCard },
  { id: 'purchases', label: 'Purchases', description: 'Purchase updates, evidence verification and payment activity', icon: CreditCard },
  { id: 'confirmations', label: 'Dealer confirmations', description: 'Requests asking you to confirm a purchase', icon: CheckCircle2 },
  { id: 'verification', label: 'Evidence & verification', description: 'Your dealership verification decisions and updates', icon: ShieldAlert },
  { id: 'announcements', label: 'Platform announcements', description: 'Important announcements from Wishlist', icon: Mail },
]

const SECTIONS = [
  { id: 'security', label: 'Security & privacy', icon: KeyRound, description: 'Password and active sessions' },
  { id: 'notifications', label: 'Notification preferences', icon: Bell, description: 'Channels and categories' },
  { id: 'platform', label: 'Platform preferences', icon: SlidersHorizontal, description: 'Timezone and display' },
  { id: 'account', label: 'Account management', icon: UserX, description: 'Deactivation and deletion requests' },
]

const DEFAULT_NOTIFICATIONS = {
  groups: { inApp: true, email: true },
  quotations: { inApp: true, email: true },
  purchases: { inApp: true, email: true },
  confirmations: { inApp: true, email: true },
  verification: { inApp: true, email: true },
  announcements: { inApp: true, email: true },
}
const DEFAULT_PREFERENCES = {
  language: 'en', timezone: 'Asia/Karachi', dateFormat: 'DD/MM/YYYY', timeFormat: '12h', currency: 'PKR', density: 'comfortable',
}

function SettingsSectionHeading({ eyebrow, title, description, icon: Icon, action }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink/5 text-ink"><Icon className="h-5 w-5" /></span>}
        <div className="min-w-0">
          {eyebrow && <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-dark">{eyebrow}</p>}
          <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">{title}</h2>
          {description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

function SettingsActions({ children, hint, className }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/60 px-4 py-3', className)}>
      {hint ? <p className="text-[11px] text-muted">{hint}</p> : <span />}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-ink/15'
      )}
    >
      <span className={cn(
        'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
        checked ? 'left-[22px]' : 'left-0.5'
      )} />
    </button>
  )
}

export default function DealerSettingsPage() {
  const queryClient = useQueryClient()
  const setToken = useAuthStore((s) => s.setToken)
  const [active, setActive] = useState('platform')
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [notifications, setNotifications] = useState(DEFAULT_NOTIFICATIONS)
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES)
  const [request, setRequest] = useState(null)
  const [requestReason, setRequestReason] = useState('')
  const [requestConfirm, setRequestConfirm] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['dealer', 'settings'],
    queryFn: () => api.get('/dealers/settings'),
  })
  const settings = data?.data?.settings
  const accountRequest = data?.data?.accountRequest

  // Relocated from Verification: dealer advance-payment configuration. This
  // uses its own form instance so it does not interfere with other settings.
  const { data: advanceData } = useQuery({ queryKey: ['dealer', 'advance-settings'], queryFn: () => api.get('/dealers/advance-settings') })
  const advance = advanceData?.data?.config
  const { register: registerAdvance, handleSubmit: handleAdvanceSubmit, reset: resetAdvance, watch: watchAdvance } = useForm()
  const advanceEnabled = watchAdvance('enabled')

  useEffect(() => {
    if (!settings) return
    const nextNotifications = { ...DEFAULT_NOTIFICATIONS }
    for (const group of Object.keys(DEFAULT_NOTIFICATIONS)) {
      nextNotifications[group] = { ...DEFAULT_NOTIFICATIONS[group], ...(settings.notifications?.[group] || {}) }
    }
    setNotifications(nextNotifications)
    setPreferences({ ...DEFAULT_PREFERENCES, ...(settings.preferences || {}) })
  }, [settings])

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

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['dealer', 'settings'] })

  const changePassword = useMutation({
    mutationFn: () => api.post('/auth/change-password', { currentPassword: passwords.current, newPassword: passwords.next }),
    onSuccess: (res) => {
      if (res?.data?.token) setToken(res.data.token)
      setPasswords({ current: '', next: '', confirm: '' })
      toast.success('Password changed. Other sessions have been signed out.')
      refresh()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change password'),
  })

  const signOutOthers = useMutation({
    mutationFn: () => api.post('/dealers/settings/sessions'),
    onSuccess: (res) => {
      if (res?.data?.token) setToken(res.data.token)
      toast.success('Signed out from all other sessions')
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not end other sessions'),
  })

  const saveSettings = useMutation({
    mutationFn: (payload) => api.patch('/dealers/settings', payload),
    onSuccess: () => { toast.success('Preferences saved'); refresh() },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save preferences'),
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
    onSuccess: () => {
      toast.success('Advance payment settings saved')
      queryClient.invalidateQueries({ queryKey: ['dealer', 'advance-settings'] })
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save advance settings'),
  })

  const requestAction = useMutation({
    mutationFn: (payload) => api.post('/dealers/settings/account-request', payload),
    onSuccess: () => {
      toast.success('Request submitted for administrator review')
      setRequest(null); setRequestReason(''); setRequestConfirm(false); refresh()
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not submit request'),
  })

  function submitPassword(e) {
    e.preventDefault()
    if (passwords.next !== passwords.confirm) return toast.error('New passwords do not match')
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(passwords.next)) return toast.error('Use at least 8 characters with a letter and a number')
    changePassword.mutate()
  }

  function previewDate() {
    const date = new Date()
    const options = { timeZone: preferences.timezone, day: '2-digit', month: '2-digit', year: 'numeric' }
    const formatted = new Intl.DateTimeFormat('en-PK', options).format(date)
    const time = new Intl.DateTimeFormat('en-PK', { timeZone: preferences.timezone, hour: '2-digit', minute: '2-digit', hour12: preferences.timeFormat === '12h' }).format(date)
    return preferences.dateFormat === 'MM/DD/YYYY'
      ? `${formatted.slice(3, 5)}/${formatted.slice(0, 2)}/${formatted.slice(6)} ${time}`
      : `${formatted} ${time}`
  }

  if (isLoading) return <LoadingState />

  return (
    <div>
      <PageHeader
        eyebrow="Dealer workspace / Preferences"
        title="Settings"
        description="Manage your security, notification delivery and display preferences. Password controls live only in Security & Privacy."
        actions={
          <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-muted">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-accent/15 text-[10px] text-accent-dark">{SECTIONS.length}</span>
            sections
          </div>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        <Card className="p-3 shadow-soft lg:sticky lg:top-24">
          <div className="mb-2 flex items-center justify-between px-1.5 py-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Settings menu</p>
            <span className="text-[10px] font-semibold text-accent-dark">{SECTIONS.findIndex((s) => s.id === active) + 1}/{SECTIONS.length}</span>
          </div>
          <nav className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1 lg:gap-1">
            {SECTIONS.map((section, index) => {
              const Icon = section.icon
              const selected = active === section.id
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActive(section.id)}
                  aria-current={selected ? 'page' : undefined}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition sm:col-auto lg:items-center',
                    selected
                      ? 'border-transparent bg-ink text-white shadow-sm'
                      : 'border-transparent text-muted hover:border-line hover:bg-canvas hover:text-ink'
                  )}
                >
                  <span className={cn(
                    'grid h-8 w-8 shrink-0 place-items-center rounded-lg transition',
                    selected ? 'bg-white/10 text-white' : 'bg-ink/5 text-ink group-hover:bg-surface'
                  )}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <span className={cn('text-[10px] font-bold', selected ? 'text-white/60' : 'text-muted')}>0{index + 1}</span>
                      <span className="truncate">{section.label}</span>
                    </span>
                    <span className={cn('mt-0.5 block truncate text-[10px]', selected ? 'text-white/60' : 'text-muted')}>{section.description}</span>
                  </span>
                </button>
              )
            })}
          </nav>
        </Card>

        <div className="min-w-0 space-y-6">
          {active === 'security' && (
            <div className="space-y-6">
              <SettingsSectionHeading
                eyebrow="Access & privacy"
                title="Security & privacy"
                description="Protect your dealership account and control where you are signed in."
                icon={KeyRound}
              />
              <Card className="shadow-soft">
                <CardHeader title="Change password" subtitle="Current password is required. Changing it ends other active sessions." />
                <CardBody>
                  <form className="max-w-xl space-y-4" onSubmit={submitPassword}>
                    <Input label="Current password *" type="password" autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} placeholder="Enter your current password" />
                    <Input label="New password *" type="password" autoComplete="new-password" value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} placeholder="At least 8 characters, letter and number" />
                    <Input label="Confirm new password *" type="password" autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} placeholder="Repeat your new password" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" loading={changePassword.isPending} disabled={!passwords.current || !passwords.next}>Update password</Button>
                      <Button variant="ghost" onClick={() => setPasswords({ current: '', next: '', confirm: '' })}>Cancel</Button>
                    </div>
                  </form>
                </CardBody>
              </Card>

              <Card className="shadow-soft">
                <CardHeader title="Session management" subtitle="JWT sessions are active on this device and any other signed-in device." />
                <CardBody>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-canvas/50 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink/5 text-ink"><Laptop className="h-5 w-5" /></span>
                      <div>
                        <p className="text-xs font-bold text-ink">This session stays signed in</p>
                        <p className="mt-1 text-xs text-muted">Signing out from other sessions revokes all older tokens but keeps this device connected.</p>
                      </div>
                    </div>
                    <Button variant="outline" loading={signOutOthers.isPending} onClick={() => signOutOthers.mutate()}>
                      <LockKeyhole className="h-4 w-4" /> Sign out other sessions
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {active === 'notifications' && (
            <div className="space-y-6">
              <SettingsSectionHeading
                eyebrow="Delivery channels"
                title="Notification preferences"
                description="Choose which updates arrive in the portal and which are also emailed."
                icon={Bell}
                action={<BadgeNote text="Saved to your account" />}
              />
              <Card className="shadow-soft">
                <CardHeader title="Delivery channels" subtitle="In-app notifications and email for each update category." />
                <CardBody className="space-y-3">
                {NOTIFICATION_GROUPS.map((group) => {
                  const Icon = group.icon
                  const value = notifications[group.id] || { inApp: true, email: true }
                  return (
                    <div key={group.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-4">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink/5 text-ink"><Icon className="h-4 w-4" /></span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink">{group.label}</p>
                          <p className="mt-0.5 text-[11px] text-muted">{group.description}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-5">
                        <div className="flex items-center gap-2">
                          <Monitor className="h-4 w-4 text-muted" />
                          <span className="hidden text-[11px] text-muted sm:inline">In-app</span>
                          <Toggle
                            checked={value.inApp}
                            label={`${group.label} in-app notifications`}
                            onChange={(v) => setNotifications({ ...notifications, [group.id]: { ...value, inApp: v } })}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-muted" />
                          <span className="hidden text-[11px] text-muted sm:inline">Email</span>
                          <Toggle
                            checked={value.email}
                            label={`${group.label} email notifications`}
                            onChange={(v) => setNotifications({ ...notifications, [group.id]: { ...value, email: v } })}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
                <SettingsActions hint="Changes take effect after saving.">
                  <Button variant="accent" loading={saveSettings.isPending} onClick={() => saveSettings.mutate({ notifications })}>Save notification preferences</Button>
                  <Button variant="ghost" onClick={() => {
                    setNotifications({ ...DEFAULT_NOTIFICATIONS, ...(settings?.notifications || {}) })
                    toast.message('Changes discarded')
                  }}>Cancel</Button>
                </SettingsActions>
              </CardBody>
            </Card>
            </div>
          )}

          {active === 'platform' && (
            <div className="space-y-6">
              <SettingsSectionHeading
                eyebrow="Regional & display"
                title="Platform preferences"
                description="Defaults for Pakistani dealerships. These settings are saved to your account."
                icon={SlidersHorizontal}
              />
              <Card className="shadow-soft">
                <CardHeader title="Regional & display format" subtitle="Timezone, date/time display and density." />
                <CardBody>
                <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
                  <Select label="Language" value={preferences.language} onChange={(e) => setPreferences({ ...preferences, language: e.target.value })} disabled>
                    <option value="en">English</option>
                  </Select>
                  <Select label="Timezone" value={preferences.timezone} onChange={(e) => setPreferences({ ...preferences, timezone: e.target.value })}>
                    <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                    <option value="UTC">UTC</option>
                  </Select>
                  <Select label="Date format" value={preferences.dateFormat} onChange={(e) => setPreferences({ ...preferences, dateFormat: e.target.value })}>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </Select>
                  <Select label="Time format" value={preferences.timeFormat} onChange={(e) => setPreferences({ ...preferences, timeFormat: e.target.value })}>
                    <option value="12h">12 hour</option>
                    <option value="24h">24 hour</option>
                  </Select>
                  <Input label="Currency display" value="PKR — Pakistani Rupee" disabled hint="Fixed platform currency" />
                  <Select label="Display density" value={preferences.density} onChange={(e) => setPreferences({ ...preferences, density: e.target.value })}>
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </Select>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/50 p-4">
                  <div className="flex items-center gap-3">
                    <Globe2 className="h-5 w-5 text-accent-dark" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Preview</p>
                      <p className="text-sm font-bold text-ink">{previewDate()} · PKR</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-ink/5 px-2.5 py-1 text-[10px] font-semibold text-muted">Pakistan · PKR</span>
                </div>
                <SettingsActions className="mt-4" hint="Country is Pakistan and currency is PKR. Language support is currently English." >
                  <Button variant="accent" loading={saveSettings.isPending} onClick={() => saveSettings.mutate({ preferences })}>Save preferences</Button>
                  <Button variant="ghost" onClick={() => setPreferences({ ...DEFAULT_PREFERENCES, ...(settings?.preferences || {}) })}>Cancel</Button>
                </SettingsActions>
              </CardBody>
            </Card>

            {/* Relocated from Verification: dealer advance-payment configuration. */}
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
            </div>
          )}

          {active === 'account' && (
            <div className="space-y-6">
              <SettingsSectionHeading
                eyebrow="Requests"
                title="Account management"
                description="Requests are reviewed by an administrator. Nothing is deleted automatically."
                icon={UserX}
              />
              <Card className="shadow-soft">
                <CardHeader title="Request review" subtitle="Deactivate or request deletion of your dealership account." />
                <CardBody className="space-y-3">
                  {accountRequest?.status === 'pending' && (
                    <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 text-xs text-ink-soft">
                      <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                      <div>
                        <p className="font-bold text-ink">Pending {accountRequest.type} request</p>
                        <p className="mt-1">Submitted {formatDate(accountRequest.requestedAt)}. Our team will review it and contact you before any change is made.</p>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink/5 text-ink"><UserX className="h-5 w-5" /></span>
                      <div>
                        <p className="text-xs font-bold text-ink">Request account deactivation</p>
                        <p className="mt-1 max-w-xl text-[11px] text-muted">Your dealership will stop appearing to buyers and all verification-dependent activities will be paused until an administrator reactivates it. Existing records are preserved.</p>
                      </div>
                    </div>
                    <Button variant="outline" disabled={accountRequest?.status === 'pending'} onClick={() => setRequest('deactivation')}>Request deactivation</Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-danger/10 text-danger"><Trash2 className="h-5 w-5" /></span>
                      <div>
                        <p className="text-xs font-bold text-ink">Request account deletion</p>
                        <p className="mt-1 max-w-xl text-[11px] text-muted">A deletion request asks the platform team to remove your account after review. Verification, quotations, purchases and billing records are never deleted by this request alone.</p>
                      </div>
                    </div>
                    <Button variant="danger" disabled={accountRequest?.status === 'pending'} onClick={() => setRequest('deletion')}>Request deletion</Button>
                  </div>
                </CardBody>
              </Card>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(request)}
        onOpenChange={(v) => !v && setRequest(null)}
        dismissible
        title={request === 'deletion' ? 'Request account deletion' : 'Request account deactivation'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRequest(null)}>Cancel</Button>
            <Button
              variant={request === 'deletion' ? 'danger' : 'primary'}
              loading={requestAction.isPending}
              disabled={requestReason.trim().length < 10 || !requestConfirm}
              onClick={() => requestAction.mutate({ type: request, reason: requestReason.trim(), confirm: requestConfirm })}
            >
              Submit request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            This does not immediately change or delete your account. An administrator reviews the request, and your existing dealership and transaction records remain intact.
          </p>
          <Textarea label="Reason *" rows={3} value={requestReason} onChange={(e) => setRequestReason(e.target.value)} placeholder="Tell us why you are making this request" />
          <label className="flex items-start gap-3 rounded-xl border border-line bg-canvas/60 p-3 text-xs text-ink-soft">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#c8a24a]" checked={requestConfirm} onChange={(e) => setRequestConfirm(e.target.checked)} />
            <span>I understand this is a request only and no data is deleted by submitting it.</span>
          </label>
        </div>
      </Modal>
    </div>
  )
}

function BadgeNote({ text }) {
  return <span className="rounded-full bg-ink/5 px-2.5 py-1 text-[10px] font-semibold text-muted">{text}</span>
}
