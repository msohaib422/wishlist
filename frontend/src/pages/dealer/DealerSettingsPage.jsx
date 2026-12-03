import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell, BellRing, CheckCircle2, Clock3, CreditCard, Globe2, KeyRound, Laptop,
  LockKeyhole, Mail, Monitor, ShieldAlert, SlidersHorizontal, Trash2, UserRound, UserX,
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
import ProfileInformationCard from '../../components/ProfileInformationCard'

const NOTIFICATION_GROUPS = [
  { id: 'groups', label: 'Groups & invitations', description: 'New group invitations, group status and voting updates', icon: BellRing },
  { id: 'quotations', label: 'Quotations', description: 'Quotation submissions, revisions, flags and expiry', icon: CreditCard },
  { id: 'purchases', label: 'Purchases', description: 'Purchase updates, evidence verification and payment activity', icon: CreditCard },
  { id: 'confirmations', label: 'Dealer confirmations', description: 'Requests asking you to confirm a purchase', icon: CheckCircle2 },
  { id: 'verification', label: 'Evidence & verification', description: 'Your dealership verification decisions and updates', icon: ShieldAlert },
  { id: 'announcements', label: 'Platform announcements', description: 'Important announcements from Wishlist', icon: Mail },
]

const SECTIONS = [
  { id: 'profile', label: 'Profile management', icon: UserRound, description: 'Personal details and picture' },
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
  const [active, setActive] = useState('profile')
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

  useEffect(() => {
    if (!settings) return
    const nextNotifications = { ...DEFAULT_NOTIFICATIONS }
    for (const group of Object.keys(DEFAULT_NOTIFICATIONS)) {
      nextNotifications[group] = { ...DEFAULT_NOTIFICATIONS[group], ...(settings.notifications?.[group] || {}) }
    }
    setNotifications(nextNotifications)
    setPreferences({ ...DEFAULT_PREFERENCES, ...(settings.preferences || {}) })
  }, [settings])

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
        eyebrow="Dealer workspace"
        title="Settings"
        description="Manage your profile, security, notification delivery and display preferences. Password controls live only in Security & Privacy."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[250px_1fr]">
        <Card className="p-2 lg:sticky lg:top-24">
          <nav className="space-y-1">
            {SECTIONS.map((section) => {
              const Icon = section.icon
              const selected = active === section.id
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActive(section.id)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition',
                    selected ? 'bg-ink text-white' : 'text-muted hover:bg-canvas hover:text-ink'
                  )}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{section.label}</span>
                    <span className={cn('block truncate text-[10px]', selected ? 'text-white/60' : 'text-muted')}>{section.description}</span>
                  </span>
                </button>
              )
            })}
          </nav>
        </Card>

        <div className="min-w-0 space-y-5">
          {active === 'profile' && (
            <>
              <div>
                <h2 className="text-base font-bold text-ink">Profile management</h2>
                <p className="mt-1 text-xs text-muted">Update the personal details shown on your account. Email changes follow the existing account verification rules and are read-only here.</p>
              </div>
              <ProfileInformationCard title="Profile information" subtitle="Full name, picture and contact details" />
            </>
          )}

          {active === 'security' && (
            <div className="space-y-5">
              <Card>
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

              <Card>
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
            <Card>
              <CardHeader
                title="Notification preferences"
                subtitle="Choose which updates arrive in the portal and which are also emailed."
                action={<BadgeNote text="Saved to your account" />}
              />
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
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="accent" loading={saveSettings.isPending} onClick={() => saveSettings.mutate({ notifications })}>Save notification preferences</Button>
                  <Button variant="ghost" onClick={() => {
                    setNotifications({ ...DEFAULT_NOTIFICATIONS, ...(settings?.notifications || {}) })
                    toast.message('Changes discarded')
                  }}>Cancel</Button>
                </div>
              </CardBody>
            </Card>
          )}

          {active === 'platform' && (
            <Card>
              <CardHeader title="Platform preferences" subtitle="Defaults for Pakistani dealerships. These settings are saved to your account." />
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
                  <div className="flex gap-2">
                    <Button variant="accent" loading={saveSettings.isPending} onClick={() => saveSettings.mutate({ preferences })}>Save preferences</Button>
                    <Button variant="ghost" onClick={() => setPreferences({ ...DEFAULT_PREFERENCES, ...(settings?.preferences || {}) })}>Cancel</Button>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-muted">Country is set to Pakistan for all dealerships. Language support is currently limited to English.</p>
              </CardBody>
            </Card>
          )}

          {active === 'account' && (
            <div className="space-y-5">
              <Card>
                <CardHeader title="Account management" subtitle="Requests are reviewed by an administrator. Nothing is deleted automatically." />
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
