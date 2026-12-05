#!/usr/bin/env node
/**
 * Reusable API-driven test: recreate the "Car Group" workflow without touching
 * MongoDB directly and without initializing any purchase.
 *
 * Accounts (fixed identities, credentials NEVER hardcoded):
 *   buyer@gmail.com (creator), buyer1@gmail.com, buyer2@gmail.com,
 *   buyer3@gmail.com, buyer4@gmail.com, dealer1@gmail.com
 *
 * Configuration (environment variables only):
 *   WISHLIST_API_URL          Required. Base API URL, e.g. http://localhost:5000/api
 *   WISHLIST_BUYER1_TOKEN ... WISHLIST_BUYER5_TOKEN   Pre-issued Bearer tokens (preferred)
 *   WISHLIST_BUYER1_PASSWORD ... WISHLIST_BUYER5_PASSWORD  Fallback login passwords
 *   WISHLIST_DEALER_TOKEN     Pre-issued dealer Bearer token
 *   WISHLIST_DEALER_PASSWORD  Fallback dealer login password
 *   WISHLIST_ALLOW_PRODUCTION=true  Required only when API URL is not localhost
 *
 * Safety:
 *   - Uses existing APIs/business logic only; never writes to MongoDB directly.
 *   - Detects an existing active "Car Group" created by buyer@gmail.com and
 *     resumes it instead of creating a duplicate.
 *   - Finds an existing verified Dealer 1 deal and submits an equivalent
 *     quotation for the new group through the normal quotation API.
 *   - All five buyers vote through /api/votes; the creator closes voting and
 *     selects the Dealer 1 deal. The script STOPS there — no purchase,
 *     payment evidence, invoice or agreement actions are performed.
 *
 * Run (test environment):
 *   WISHLIST_API_URL=http://localhost:5000/api \
 *   WISHLIST_BUYER1_PASSWORD=... ... WISHLIST_DEALER_PASSWORD=... \
 *   node scripts/create-car-group-test.mjs
 */

const BUYERS = [
  'buyer@gmail.com',
  'buyer1@gmail.com',
  'buyer2@gmail.com',
  'buyer3@gmail.com',
  'buyer4@gmail.com',
];
const DEALER_EMAIL = 'dealer1@gmail.com';
const GROUP_TITLE = 'Car Group';
const TERMINAL_GROUP_STATUSES = ['cancelled', 'completed', 'no_deal', 'expired'];

const API_URL = String(process.env.WISHLIST_API_URL || '').replace(/\/+$/, '');
const ALLOW_PRODUCTION = String(process.env.WISHLIST_ALLOW_PRODUCTION || '').toLowerCase() === 'true';

function log(step, message) {
  console.log(`[${step}] ${message}`);
}
function fail(step, message) {
  throw new Error(`[${step}] ${message}`);
}

async function api(path, { token, method = 'GET', body } = {}) {
  if (!API_URL) fail('config', 'WISHLIST_API_URL is not configured');
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    fail('network', `Cannot reach ${API_URL}${path}: ${err.message}`);
  }
  let payload = {};
  try {
    payload = await response.json();
  } catch (_) {
    payload = {};
  }
  if (!response.ok) {
    const message = payload?.message || `HTTP ${response.status}`;
    throw Object.assign(new Error(message), { status: response.status, path });
  }
  return payload;
}

function isLocalUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch (_) {
    return false;
  }
}

function assertSafeEnvironment() {
  if (!API_URL) fail('config', 'Set WISHLIST_API_URL (for example http://localhost:5000/api).');
  let parsed;
  try {
    parsed = new URL(API_URL);
  } catch (_) {
    fail('config', 'WISHLIST_API_URL is not a valid URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) fail('config', 'WISHLIST_API_URL must be http(s).');
  if (!isLocalUrl(API_URL) && !ALLOW_PRODUCTION) {
    fail('config', 'Refusing to run against a non-local API. Set WISHLIST_ALLOW_PRODUCTION=true only with explicit authorization.');
  }
  log('config', `Using API ${API_URL}${ALLOW_PRODUCTION ? ' (explicitly authorized target)' : ' (local)'}`);
}

async function authenticate(email, tokenEnv, passwordEnv, expectedRole) {
  let token = process.env[tokenEnv] || '';
  let user = null;
  if (token) {
    try {
      user = (await api('/auth/me', { token })).data.user;
    } catch (err) {
      fail('auth', `${tokenEnv} is invalid or expired: ${err.message}`);
    }
  } else {
    const password = process.env[passwordEnv] || '';
    if (!password) fail('auth', `Provide ${tokenEnv} or ${passwordEnv} for ${email}.`);
    const result = await api('/auth/login', { method: 'POST', body: { email, password } });
    token = result.data.token;
    user = result.data.user;
  }
  if (!user || String(user.email || '').toLowerCase() !== email.toLowerCase()) {
    fail('auth', `${email} could not be verified (account mismatch).`);
  }
  if (expectedRole && user.role !== expectedRole) {
    fail('auth', `${email} is a ${user.role}, expected ${expectedRole}.`);
  }
  return { email, token, user };
}

async function main() {
  assertSafeEnvironment();

  // 1. Verify all five buyer accounts and Dealer 1 exist via authentication.
  const buyers = [];
  for (let i = 0; i < BUYERS.length; i += 1) {
    const buyer = await authenticate(
      BUYERS[i],
      `WISHLIST_BUYER${i + 1}_TOKEN`,
      `WISHLIST_BUYER${i + 1}_PASSWORD`,
      'buyer'
    );
    buyers.push(buyer);
    log('accounts', `Verified buyer ${buyer.email}`);
  }
  const creator = buyers[0];
  const dealer = await authenticate(DEALER_EMAIL, 'WISHLIST_DEALER_TOKEN', 'WISHLIST_DEALER_PASSWORD', 'dealer');
  const profile = (await api('/dealers/profile/me', { token: dealer.token })).data.dealer;
  if (!profile || !profile._id) fail('accounts', 'Dealer 1 profile could not be verified.');
  if (String(profile.user?.email || '').toLowerCase() !== DEALER_EMAIL) {
    fail('accounts', 'The authenticated dealer is not dealer1@gmail.com.');
  }
  if (profile.verificationStatus !== 'verified') {
    fail('accounts', `Dealer 1 is not verified (${profile.verificationStatus || 'unknown'}); stop safely.`);
  }
  log('accounts', `Verified Dealer 1 profile (${profile.businessName || DEALER_EMAIL})`);

  // 2. Find an existing, valid deal belonging specifically to Dealer 1.
  const mine = await api('/offers/mine?status=selected&limit=50', { token: dealer.token });
  const deals = (mine.data || []).filter((offer) => String(offer.dealer) === String(profile._id));
  if (!deals.length) fail('deal', 'No existing selected deal belonging to Dealer 1 was found; stop safely.');
  const sourceDeal = deals[0];
  if (!String(sourceDeal.group?._id || sourceDeal.group)) fail('deal', 'Dealer 1 deal has no group reference.');
  log('deal', `Found Dealer 1 deal ${String(sourceDeal._id).slice(-8).toUpperCase()} (vehicle group ${String(sourceDeal.group._id || sourceDeal.group).slice(-8).toUpperCase()})`);

  const sourceGroup = (await api(`/groups/${sourceDeal.group._id || sourceDeal.group}`, { token: creator.token })).data.group;
  if (!sourceGroup || sourceGroup.isDeleted || TERMINAL_GROUP_STATUSES.includes(sourceGroup.status)) {
    fail('deal', 'The Dealer 1 deal belongs to a closed group; stop safely.');
  }
  const vehicleId = String(sourceGroup?.vehicle?._id || sourceGroup?.vehicle || '');
  if (!vehicleId) fail('deal', 'The Dealer 1 deal vehicle cannot be resolved through the group API.');
  await api(`/catalog/vehicles/${vehicleId}`, { token: creator.token });
  log('deal', `Vehicle ${vehicleId.slice(-8).toUpperCase()} is available for group creation`);

  // 3. Detect an existing active Car Group (idempotency) before creating another.
  const myGroups = (await api('/groups/mine', { token: creator.token })).data.items || [];
  const candidates = myGroups.filter(
    (group) => group.title === GROUP_TITLE && !group.isDeleted && !TERMINAL_GROUP_STATUSES.includes(group.status)
  );
  if (candidates.length > 1) fail('group', 'Multiple active Car Groups exist; refusing to guess which one to resume.');
  let group;
  let createdGroup = false;
  if (candidates.length === 1) {
    group = candidates[0];
    if (String(group.createdBy?._id || group.createdBy) !== String(creator.user._id)) {
      fail('group', 'The existing Car Group was not created by buyer@gmail.com; stop safely.');
    }
    log('group', `Resuming existing Car Group ${String(group._id).slice(-8).toUpperCase()} (status ${group.status})`);
  } else {
    const payload = {
      vehicle: vehicleId,
      title: GROUP_TITLE,
      description: 'Automated test group with five existing buyer accounts (voting test).',
      targetSize: 5,
      joinDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    };
    if (creator.user.city) payload.city = creator.user.city;
    if (creator.user.state) payload.state = creator.user.state;
    group = (await api('/groups', { token: creator.token, method: 'POST', body: payload })).data.group;
    createdGroup = true;
    log('group', `Created Car Group ${String(group._id).slice(-8).toUpperCase()} with target size 5`);
  }
  const groupId = String(group._id);

  // 4. Add the four non-creator buyers, using the real join endpoint.
  const details = await api(`/groups/${groupId}`, { token: creator.token });
  const activeMemberIds = new Set((details.members || []).map((m) => String(m.user?._id || m.user)));
  if (!activeMemberIds.has(String(creator.user._id))) fail('members', 'Creator is not an active group member.');
  for (const buyer of buyers.slice(1)) {
    if (activeMemberIds.has(String(buyer.user._id))) {
      log('members', `${buyer.email} is already a member`);
      continue;
    }
    if (details.group.status !== 'forming') {
      fail('members', `Group is ${details.group.status}; cannot add ${buyer.email} safely.`);
    }
    await api(`/groups/${groupId}/join`, { token: buyer.token, method: 'POST', body: {} });
    activeMemberIds.add(String(buyer.user._id));
    log('members', `${buyer.email} joined the group`);
  }

  const refreshed = (await api(`/groups/${groupId}`, { token: creator.token })).data;
  const members = refreshed.members || [];
  if (members.length !== 5) fail('members', `Expected exactly 5 members, found ${members.length}; stop safely.`);
  const memberEmails = await Promise.all(
    members.map(async (m) => {
      const id = String(m.user?._id || m.user);
      if (id === String(creator.user._id)) return creator.email;
      const match = buyers.find((b) => String(b.user._id) === id);
      return match ? match.email : id;
    })
  );
  for (const email of BUYERS) {
    if (!memberEmails.includes(email)) fail('members', `${email} is not an active member; stop safely.`);
  }
  log('members', 'All five required buyer accounts are active members');

  // 5. Submit Dealer 1's quotation for this group through the normal API.
  let offer = (refreshed.offers || []).find(
    (o) => String(o.dealer?._id || o.dealer) === String(profile._id) && ['active', 'selected'].includes(o.status)
  );
  if (!offer) {
    if (refreshed.group.status !== 'locked') {
      fail('quotation', `Group status is ${refreshed.group.status}; quotations require a locked group.`);
    }
    const payload = {
      pricePerUnit: sourceDeal.pricePerUnit,
      finalPrice: sourceDeal.finalPrice,
      currency: 'PKR',
      priceType: sourceDeal.priceType || 'unspecified',
      discount: sourceDeal.discount || 0,
      onRoadPrice: sourceDeal.onRoadPrice,
      deliveryDays: sourceDeal.deliveryDays,
      validityDays: sourceDeal.validityDays || 7,
      availability: sourceDeal.availability || 'unspecified',
      deliveryLocation: sourceDeal.deliveryLocation,
      warranty: sourceDeal.warranty,
      termsAndConditions: sourceDeal.termsAndConditions,
      message: sourceDeal.message,
    };
    for (const key of Object.keys(payload)) if (payload[key] === undefined || payload[key] === null) delete payload[key];
    offer = (await api(`/offers/groups/${groupId}`, { token: dealer.token, method: 'POST', body: payload })).data.offer;
    log('quotation', `Submitted Dealer 1 quotation ${String(offer._id).slice(-8).toUpperCase()} for the group`);
  } else {
    log('quotation', `Reusing existing Dealer 1 quotation ${String(offer._id).slice(-8).toUpperCase()}`);
  }
  const offerId = String(offer._id);

  // 6. Open voting (creator) if needed.
  let current = (await api(`/groups/${groupId}`, { token: creator.token })).data.group;
  if (current.status === 'locked') {
    await api(`/groups/${groupId}/open-voting`, { token: creator.token, method: 'POST', body: {} });
    log('voting', 'Voting opened by the group creator');
    current = (await api(`/groups/${groupId}`, { token: creator.token })).data.group;
  }
  if (!['voting', 'deal_selected'].includes(current.status)) {
    fail('voting', `Cannot complete voting while group status is ${current.status}.`);
  }
  if (current.status === 'deal_selected' && String(current.selectedOffer) !== offerId) {
    fail('voting', 'The group already selected a different deal; stop safely.');
  }

  // 7. Every buyer votes for the Dealer 1 offer through the voting API.
  const round = Number(current.votingRound || 1);
  for (const buyer of buyers) {
    const mineVote = (await api(`/votes/${groupId}/mine`, { token: buyer.token })).data;
    if (mineVote.offer && String(mineVote.offer) === offerId) {
      log('voting', `${buyer.email} already voted for the Dealer 1 deal in round ${mineVote.round}`);
      continue;
    }
    if (current.status !== 'voting') {
      fail('voting', `${buyer.email} cannot vote because voting is closed.`);
    }
    await api(`/votes/${groupId}`, { token: buyer.token, method: 'POST', body: { offer: offerId } });
    const confirmed = (await api(`/votes/${groupId}/mine`, { token: buyer.token })).data;
    if (!confirmed.offer || String(confirmed.offer) !== offerId || Number(confirmed.round) !== round) {
      fail('voting', `${buyer.email}'s vote was not recorded correctly for round ${round}.`);
    }
    log('voting', `${buyer.email} voted for the Dealer 1 deal (round ${round})`);
  }

  const progress = (await api(`/votes/${groupId}/progress`, { token: creator.token })).data;
  if (Number(progress.votesCast) < 5) fail('voting', `Only ${progress.votesCast} votes were recorded; stop safely.`);
  log('voting', `All 5 votes recorded for round ${progress.round}`);

  // 8. Creator closes voting and selects the Dealer 1 deal (existing workflow).
  current = (await api(`/groups/${groupId}`, { token: creator.token })).data.group;
  if (current.status === 'voting') {
    await api(`/groups/${groupId}/close-voting`, { token: creator.token, method: 'POST', body: {} });
    await api(`/groups/${groupId}/select-deal`, { token: creator.token, method: 'POST', body: { offer: offerId } });
    log('deal', `Creator selected Dealer 1 deal ${offerId.slice(-8).toUpperCase()}`);
  }

  // 9. Final verification, then STOP. No purchase/payment/invoice actions.
  const finalGroup = (await api(`/groups/${groupId}`, { token: creator.token })).data.group;
  if (finalGroup.status !== 'deal_selected' || String(finalGroup.selectedOffer) !== offerId) {
    fail('verify', 'Final group state does not show the Dealer 1 deal as selected.');
  }
  log('done', `Car Group ${groupId.slice(-8).toUpperCase()} is ready: 5 members, 5 votes, Dealer 1 deal selected.`);
  log('done', `${createdGroup ? 'Created' : 'Resumed'} group; no duplicate group created. Workflow stopped after voting/selection — no purchase was initialized.`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
