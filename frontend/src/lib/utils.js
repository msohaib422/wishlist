import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const CURRENCY = { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs.' }

/** Rs. 1,250,000.00 — PKR is the platform standard; no conversion is applied. */
export function formatPKR(value) {
  const n = Number(value || 0)
  return `${CURRENCY.symbol} ${n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Backwards-compatible alias: all money display now uses PKR. */
export function formatINR(value, compact = false) {
  const n = Number(value || 0)
  if (compact) {
    if (n >= 10000000) return `Rs. ${(n / 10000000).toFixed(2)} Cr`
    if (n >= 100000) return `Rs. ${(n / 100000).toFixed(2)} Lac`
    if (n >= 1000) return `Rs. ${(n / 1000).toFixed(1)}k`
  }
  return formatPKR(n)
}

export function formatDate(value, opts = {}) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...opts,
  }).format(new Date(value))
}

export function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function timeLeft(value) {
  if (!value) return '—'
  const ms = new Date(value).getTime() - Date.now()
  if (ms <= 0) return 'Closed'
  const days = Math.floor(ms / 86400000)
  if (days >= 1) return `${days}d ${Math.floor((ms % 86400000) / 3600000)}h left`
  const hours = Math.floor(ms / 3600000)
  if (hours >= 1) return `${hours}h ${Math.floor((ms % 3600000) / 60000)}m left`
  return `${Math.max(1, Math.floor(ms / 60000))}m left`
}

export function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

export const statusTone = {
  forming: 'info',
  locked: 'warning',
  voting: 'info',
  deal_selected: 'success',
  completed: 'success',
  expired: 'muted',
  cancelled: 'danger',
  no_deal: 'danger',
  active: 'success',
  expired_offer: 'muted',
  withdrawn: 'muted',
  selected: 'success',
  not_selected: 'muted',
  pending_dealer_confirmation: 'warning',
  confirmed: 'info',
  evidence_submitted: 'info',
  under_verification: 'warning',
  verified: 'success',
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  suspended: 'danger',
  unverified: 'muted',
  not_started: 'muted',
  in_progress: 'info',
  submitted: 'warning',
  under_review: 'info',
  action_required: 'warning',
  open: 'info',
  investigating: 'warning',
  resolved: 'success',
  dismissed: 'muted',
  paid: 'success',
}

export function titleCase(value = '') {
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function getErrorMessage(err) {
  const message = err?.response?.data?.message || err?.message || 'Something went wrong'
  const details = err?.response?.data?.details
  if (Array.isArray(details) && details.length) {
    const summary = details.map((d) => `${d.field}: ${(d.messages || []).join(', ')}`).join('; ')
    return `${message} (${summary})`
  }
  return message
}

export function getFieldErrors(err) {
  return err?.response?.data?.details || []
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
