/**
 * Single source of truth for group lifecycle statuses.
 *
 * The canonical status keys live on the Group model (`GROUP_STATUS`); this
 * module adds presentation metadata + terminal-state helpers so nothing else
 * needs to hardcode duplicate status lists.
 */
const Group = require('../models/Group');

const GROUP_STATUS = Group.GROUP_STATUS;

/** Statuses from which no further lifecycle transitions occur. */
const TERMINAL_GROUP_STATUSES = ['completed', 'cancelled', 'no_deal', 'expired'];

/** A group in one of these states accepts new members. */
const RECRUITING_GROUP_STATUSES = ['forming'];

/**
 * Friendly labels + tone + description per canonical status key.
 * Keys must exactly match GROUP_STATUS.
 */
const GROUP_STATUS_META = {
  forming: { label: 'Forming', tone: 'info', description: 'Accepting members until the joining deadline or target is reached.' },
  locked: { label: 'Locked', tone: 'warning', description: 'Target met; dealer negotiations and quotations are open.' },
  voting: { label: 'Voting', tone: 'info', description: 'Members are voting on submitted dealer quotations.' },
  deal_selected: { label: 'Deal Selected', tone: 'success', description: 'A winning quotation was selected; purchases are in progress.' },
  completed: { label: 'Completed', tone: 'success', description: 'All member purchases are verified.' },
  expired: { label: 'Expired', tone: 'muted', description: 'Joining deadline passed without reaching the target.' },
  cancelled: { label: 'Cancelled', tone: 'danger', description: 'Group was cancelled; history is preserved.' },
  no_deal: { label: 'No Deal', tone: 'danger', description: 'Closed without a selected deal.' },
};

/**
 * Display order for canonical statuses in filters/badges. Keys are exactly
 * GROUP_STATUS — no additional statuses are introduced.
 */
const GROUP_STATUS_ORDER = ['forming', 'locked', 'voting', 'deal_selected', 'completed', 'no_deal', 'expired', 'cancelled'];

/**
 * Input aliases (human names) -> canonical keys. NOT additional statuses:
 * nothing new is stored; filtering still returns canonical keys.
 */
const GROUP_STATUS_ALIASES = {
  recruiting: 'forming',
  open: 'forming',
  target_reached: 'locked',
  'target reached': 'locked',
  negotiating: 'locked',
  negotiation: 'locked',
  purchase_in_progress: 'deal_selected',
  'purchase in progress': 'deal_selected',
  negotiation_failed: 'no_deal',
  'negotiation failed': 'no_deal',
  no_deal: 'no_deal',
};

function canonicalStatus(input) {
  if (!input) return input;
  const raw = String(input).trim();
  if (GROUP_STATUS.includes(raw)) return raw;
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  if (GROUP_STATUS.includes(key)) return key;
  return GROUP_STATUS_ALIASES[key] || GROUP_STATUS_ALIASES[raw.toLowerCase()] || raw;
}

function isTerminal(status) {
  return TERMINAL_GROUP_STATUSES.includes(status);
}

function groupStatusMeta(status) {
  return GROUP_STATUS_META[status] || { label: status, tone: 'muted', description: '' };
}

function groupStatuses() {
  // canonical keys in requirement display order; no synthetic statuses
  const keys = GROUP_STATUS_ORDER.filter((k) => GROUP_STATUS.includes(k));
  for (const k of GROUP_STATUS) if (!keys.includes(k)) keys.push(k);
  return keys.map((key) => ({ key, value: key, canonicalKey: key, ...groupStatusMeta(key), terminal: isTerminal(key) }));
}

/** Requirement-style synonyms for the status filter UI; map to canonical keys. */
const FILTER_SYNONYMS = [
  { label: 'Recruiting', value: 'recruiting', canonicalKey: 'forming' },
  { label: 'Target Reached', value: 'target_reached', canonicalKey: 'locked' },
  { label: 'Negotiating', value: 'negotiating', canonicalKey: 'locked' },
  { label: 'Voting', value: 'voting', canonicalKey: 'voting' },
  { label: 'Deal Selected', value: 'deal_selected', canonicalKey: 'deal_selected' },
  { label: 'Purchase in Progress', value: 'purchase_in_progress', canonicalKey: 'deal_selected' },
  { label: 'Completed', value: 'completed', canonicalKey: 'completed' },
  { label: 'Expired', value: 'expired', canonicalKey: 'expired' },
  { label: 'Cancelled', value: 'cancelled', canonicalKey: 'cancelled' },
  { label: 'Negotiation Failed', value: 'negotiation_failed', canonicalKey: 'no_deal' },
];

/**
 * Canonical app statuses (no duplicate definitions in storage).
 */
function statusFilters() {
  return groupStatuses().map((s) => ({ key: s.key, value: s.key, label: s.label, canonicalKey: s.key, terminal: s.terminal }));
}

module.exports = {
  GROUP_STATUS,
  TERMINAL_GROUP_STATUSES,
  RECRUITING_GROUP_STATUSES,
  GROUP_STATUS_META,
  GROUP_STATUS_ORDER,
  GROUP_STATUS_ALIASES,
  canonicalStatus,
  isTerminal,
  groupStatusMeta,
  groupStatuses,
  statusFilters,
  FILTER_SYNONYMS,
};
