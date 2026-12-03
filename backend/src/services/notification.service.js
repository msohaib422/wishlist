const Notification = require('../models/Notification');
const EmailLog = require('../models/EmailLog');
const User = require('../models/User');
const Dealer = require('../models/Dealer');
const { sendEmail } = require('../config/email');
const logger = require('../utils/logger');

/** Map persisted notification types to dealer-configurable preference groups. */
const CATEGORY_BY_TYPE = {
  group_created: 'groups', group_joined: 'groups', group_locked: 'groups',
  group_expired: 'groups', group_cancelled: 'groups', group_status: 'groups',
  voting_opened: 'groups', vote_cast: 'groups', deal_selected: 'groups', no_deal: 'groups',
  offer_submitted: 'quotations', offer_revised: 'quotations', offer_expired: 'quotations',
  offer_withdrawn: 'quotations', quotation_flagged: 'quotations',
  quotation_flag_resolved: 'quotations', quotation_admin_withdrawn: 'quotations',
  quotation_lifecycle_changed: 'quotations',
  purchase_initiated: 'purchases', purchase_status: 'purchases',
  purchase_verified: 'purchases', report_update: 'purchases', review_received: 'purchases',
  purchase_confirmed: 'confirmations',
  dealer_verified: 'verification', dealer_rejected: 'verification',
  buyer_verified: 'verification', buyer_rejected: 'verification',
};
const categoryFor = (type) => CATEGORY_BY_TYPE[type] || 'announcements';

/**
 * Persist a notification and optionally send exactly one transactional email.
 * A unique dedupe key prevents repeated requests / polling ticks from emailing twice.
 */
async function notify(recipientOrOptions, options) {
  // Accept both notify({ recipient, ... }) and notify(recipientId, { ... }).
  const isOptionsObject =
    recipientOrOptions &&
    typeof recipientOrOptions === 'object' &&
    !Array.isArray(recipientOrOptions) &&
    (recipientOrOptions.recipient !== undefined || recipientOrOptions.title !== undefined);
  const payload = isOptionsObject ? recipientOrOptions : { ...(options || {}), recipient: recipientOrOptions };
  let {
    recipient,
    type = 'system',
    title,
    message,
    data = {},
    link = '',
    email = false,
    emailSubject,
    dedupeKey,
  } = payload;

  // Dealer notification preferences are enforced at delivery time for both
  // supported channels, so toggles in Settings are real controls.
  if (recipient) {
    const dealer = await Dealer.findOne({ user: recipient }).select('settings.notifications').lean();
    const channel = dealer?.settings?.notifications?.[categoryFor(type)];
    if (channel?.inApp === false) return null;
    if (channel?.email === false) email = false;
  }

  let notification;
  try {
    if (dedupeKey) {
      // Atomic upsert: concurrent/repeated calls for the same event keep a
      // single persisted record instead of creating duplicates.
      notification = await Notification.findOneAndUpdate(
        { recipient, dedupeKey },
        { $setOnInsert: { recipient, type, title, message, data, link, dedupeKey } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } else {
      notification = await Notification.create({ recipient, type, title, message, data, link });
    }
  } catch (err) {
    if (err?.code === 11000 && dedupeKey) {
      notification = await Notification.findOne({ recipient, dedupeKey });
      if (notification) return notification;
    }
    logger.error(`Failed to persist notification to ${recipient}: ${err.message}`);
    return null;
  }

  if (email) {
    // Fire-and-forget with its own error handling: notifications must not fail a business action.
    setImmediate(async () => {
      try {
        const key = dedupeKey || `notification:${notification._id}`;
        // Claim the key atomically. If it already exists, another caller handled the email.
        const claim = await EmailLog.findOneAndUpdate(
          { key },
          { $setOnInsert: { key, to: '', subject: emailSubject || title, status: 'pending' } },
          { upsert: true, new: false }
        ).lean();
        if (claim) return; // existing claim -> duplicate suppressed

        const user = await User.findById(recipient).select('email name').lean();
        if (!user) return;
        const result = await sendEmail({
          to: user.email,
          subject: emailSubject || title,
          html: `<div style="font-family:sans-serif;max-width:560px"><h2>${title}</h2><p>${message}</p>${
            link ? `<p><a href="${link}">View details</a></p>` : ''
          }<hr/><small>Wishlist — group-buying automotive marketplace</small></div>`,
        });
        await EmailLog.updateOne(
          { key },
          {
            $set: {
              to: user.email,
              subject: emailSubject || title,
              status: result.sent ? 'sent' : result.reason === 'email_disabled' ? 'skipped' : 'failed',
              reason: result.reason || '',
            },
          }
        );
      } catch (err) {
        logger.error(`Email pipeline error: ${err.message}`);
      }
    });
  }

  return notification;
}

async function notifyMany(recipients, payload) {
  const unique = [...new Set(recipients.filter(Boolean).map(String))];
  if (!unique.length) return [];
  return Promise.all(unique.map((recipient) => notify({ ...payload, recipient })));
}

/** Active administrators only — the single shared admin-fanout helper. */
async function notifyAdmins(payload) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
  if (!admins.length) return [];
  return notifyMany(admins.map((a) => String(a._id)), payload);
}

async function markRead(notificationId, userId) {
  return Notification.findOneAndUpdate(
    { _id: notificationId, recipient: userId },
    { $set: { read: true, readAt: new Date() } },
    { new: true }
  );
}

async function markAllRead(userId) {
  return Notification.updateMany({ recipient: userId, read: false }, { $set: { read: true, readAt: new Date() } });
}

module.exports = { notify, notifyMany, notifyAdmins, markRead, markAllRead };
