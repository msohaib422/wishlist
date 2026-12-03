const mongoose = require('mongoose');
const Dealer = require('../models/Dealer');
const DealerVerification = require('../models/DealerVerification');
const ApiError = require('../utils/ApiError');
const {
  identitySectionSchema,
  representativeSectionSchema,
  addressSectionSchema,
  operationsSectionSchema,
} = require('../utils/validators');

const SECTION_VALIDATORS = {
  identity: identitySectionSchema,
  representative: representativeSectionSchema,
  address: addressSectionSchema,
  operations: operationsSectionSchema,
};
const SECTIONS = Object.keys(SECTION_VALIDATORS);

// Legacy Dealer statuses are mapped onto the new workflow so existing records
// keep working without a destructive migration.
const LEGACY_STATUS_MAP = {
  unverified: 'not_started',
  pending: 'submitted',
  verified: 'verified',
  rejected: 'rejected',
  suspended: 'expired',
};

const DEALER_STATUS_MAP = {
  not_started: 'unverified',
  in_progress: 'in_progress',
  submitted: 'submitted',
  under_review: 'under_review',
  action_required: 'action_required',
  verified: 'verified',
  rejected: 'rejected',
  expired: 'expired',
};

function normalizeCnic(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 13) return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
  return String(value || '').trim();
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function historyEntry(action, app, actor, actorRole, extra = {}) {
  app.history.push({
    action,
    section: extra.section || '',
    fromStatus: extra.fromStatus || '',
    toStatus: extra.toStatus || '',
    actor: actor || undefined,
    actorRole: actorRole || 'dealer',
    message: extra.message || '',
    at: new Date(),
  });
}

async function getOrCreateApplication(dealer, user) {
  let application = await DealerVerification.findOne({ dealer: dealer._id });
  if (application) return application;

  const status = LEGACY_STATUS_MAP[dealer.verificationStatus] || 'not_started';
  application = await DealerVerification.create({
    dealer: dealer._id,
    user: dealer.user || user._id,
    status,
    history: [{
      action: 'application_created',
      fromStatus: '',
      toStatus: status,
      actor: dealer.user || user._id,
      actorRole: 'dealer',
      message: 'Verification application created.',
      at: new Date(),
    }],
  });
  return application;
}

/** Validate the stored sections and return the ones still missing/invalid. */
function missingSections(application) {
  const missing = [];
  for (const section of SECTIONS) {
    const result = SECTION_VALIDATORS[section].safeParse(application.sections?.[section] || {});
    if (!result.success) {
      missing.push({
        section,
        fields: result.error.issues.map((issue) => issue.path.join('.') || section),
      });
    }
  }
  return missing;
}

function sectionComplete(application, section) {
  return SECTION_VALIDATORS[section].safeParse(application.sections?.[section] || {}).success;
}

function syncPublicProfile(dealer, application) {
  const { identity, address, operations } = application.sections;
  const i = identitySectionSchema.safeParse(identity);
  const a = addressSectionSchema.safeParse(address);
  const o = operationsSectionSchema.safeParse(operations);
  if (i.success) {
    dealer.businessName = i.data.displayName;
    dealer.legalName = i.data.legalName;
    dealer.displayName = i.data.displayName;
    dealer.businessType = i.data.businessType;
    dealer.registrationType = i.data.registrationType || '';
    dealer.registrationNumber = i.data.registrationNumber || '';
    dealer.yearEstablished = i.data.yearEstablished;
    dealer.phone = i.data.phone;
    dealer.businessEmail = i.data.email;
    dealer.website = i.data.website || '';
  }
  if (a.success) {
    dealer.address.line1 = a.data.line1;
    dealer.address.line2 = a.data.line2 || '';
    dealer.address.city = a.data.city;
    dealer.address.state = a.data.state;
    dealer.address.pincode = a.data.postalCode;
    dealer.address.country = a.data.country || 'Pakistan';
    dealer.showroomInfo = a.data.showroomInfo || '';
    dealer.serviceAreas = splitList(a.data.serviceAreas);
  }
  if (o.success) {
    dealer.description = o.data.description;
    dealer.yearsInBusiness = o.data.yearsInBusiness;
    dealer.dealershipType = o.data.dealershipType;
    dealer.specialization = o.data.specialization;
    dealer.vehicleCategories = o.data.vehicleCategories;
    dealer.brands = o.data.brands;
    dealer.operatingHours = o.data.operatingHours || '';
    if (!splitList(a.success ? a.data.serviceAreas : '').length) {
      dealer.serviceAreas = splitList(o.data.serviceAreas);
    }
    if (!dealer.showroomInfo && o.data.showroomInfo) dealer.showroomInfo = o.data.showroomInfo;
  }
}

function getApplication(dealerOrId) {
  const dealerId = dealerOrId?._id || dealerOrId;
  return DealerVerification.findOne({ dealer: dealerId });
}

async function getForDealer(dealer) {
  return getOrCreateApplication(dealer, { _id: dealer.user });
}

/** Save / validate one section and keep the public dealership profile in sync. */
async function saveSection(dealer, section, rawData, userId) {
  const validator = SECTION_VALIDATORS[section];
  if (!validator) throw ApiError.badRequest('Unknown verification section');
  const parsed = validator.safeParse(rawData || {});
  if (!parsed.success) {
    const err = ApiError.unprocessable('Please correct the highlighted fields');
    err.details = parsed.error.issues.map((issue) => ({
      field: `${section}.${issue.path.join('.')}`,
      messages: [issue.message],
    }));
    throw err;
  }
  if (['submitted', 'under_review', 'verified'].includes(DEALER_STATUS_MAP[dealer.verificationStatus] || dealer.verificationStatus)) {
    throw ApiError.conflict('This application is locked while it is being reviewed');
  }

  const application = await getOrCreateApplication(dealer, { _id: userId || dealer.user });
  if (['submitted', 'under_review', 'verified'].includes(application.status)) {
    throw ApiError.conflict('This application is locked while it is being reviewed');
  }

  const data = { ...parsed.data };
  if (section === 'representative') data.cnic = normalizeCnic(data.cnic);
  application.sections[section] = data;

  const wasComplete = application.completedSections.includes(section);
  const isComplete = true; // data already validated by the section schema
  if (isComplete && !wasComplete) application.completedSections.push(section);
  if (!isComplete && wasComplete) {
    application.completedSections = application.completedSections.filter((s) => s !== section);
  }
  if (application.status === 'not_started') application.status = 'in_progress';

  historyEntry(application.status === 'in_progress' && !wasComplete ? 'section_completed' : 'section_updated', application, userId, 'dealer', {
    section,
    fromStatus: 'not_started',
    toStatus: application.status,
  });
  syncPublicProfile(dealer, application);
  await application.save();
  await dealer.save();
  return application;
}

/** Submit the complete application. No legal documents are required. */
async function submit(dealer, userId) {
  const application = await getOrCreateApplication(dealer, { _id: userId || dealer.user });
  if (['submitted', 'under_review', 'verified'].includes(application.status)) {
    throw ApiError.conflict('This application has already been submitted and is awaiting a decision');
  }

  const missing = missingSections(application);
  if (missing.length) {
    const err = ApiError.badRequest('Complete all sections before submitting your application');
    err.details = missing;
    throw err;
  }

  const previousStatus = application.status;
  const resubmission = ['action_required', 'rejected', 'expired', 'in_progress'].includes(previousStatus);
  application.revision = (application.revision || 0) + 1;
  application.status = 'submitted';
  application.submissions.push({
    revision: application.revision,
    submittedAt: new Date(),
    status: 'submitted',
  });
  application.feedback = { section: '', message: '', reviewedBy: undefined, reviewedAt: undefined, decision: '' };
  application.review = { startedAt: undefined, decidedAt: undefined, decidedBy: undefined, decision: '' };

  historyEntry(resubmission ? 'resubmitted' : 'submitted', application, userId, 'dealer', {
    fromStatus: previousStatus,
    toStatus: 'submitted',
    message: resubmission
      ? `Application resubmitted (revision ${application.revision}).`
      : `Application submitted (revision ${application.revision}).`,
  });

  syncPublicProfile(dealer, application);
  dealer.verificationStatus = 'submitted';
  dealer.verificationSubmittedAt = new Date();
  dealer.rejectionReason = '';
  await application.save();
  await dealer.save();
  return application;
}

/**
 * Apply an administrator decision to both the application and the canonical
 * Dealer status. Preserves every previous submission and feedback event.
 */
async function adminDecide(dealer, decision, { reason = '', section = '' } = {}, adminId) {
  const application = await getOrCreateApplication(dealer, { _id: dealer.user });
  const previousStatus = application.status;
  // Application statuses are the seven-stage workflow; legacy names are only
  // used on the Dealer document so existing guards keep working unchanged.
  const mapped = {
    unverified: 'not_started',
    suspended: 'expired',
    pending: 'submitted',
  }[decision] || decision;
  const dealerStatus = DEALER_STATUS_MAP[decision] || decision;
  application.status = mapped;
  application.review = {
    startedAt: application.review?.startedAt || new Date(),
    decidedAt: new Date(),
    decidedBy: adminId,
    decision,
  };

  if (decision === 'action_required' || decision === 'rejected') {
    application.feedback = {
      section: section || '',
      message: reason || '',
      reviewedBy: adminId,
      reviewedAt: new Date(),
      decision,
    };
  }

  const action = {
    verified: 'approved',
    rejected: 'rejected',
    action_required: 'feedback_requested',
    under_review: 'review_started',
    expired: 'expired',
    suspended: 'suspended',
    pending: 'review_started',
    unverified: 'reset',
  }[decision] || 'decision_recorded';

  historyEntry(action, application, adminId, 'admin', {
    section,
    fromStatus: previousStatus,
    toStatus: mapped,
    message: reason || '',
  });

  dealer.verificationStatus = dealerStatus;
  dealer.reviewedBy = adminId;
  dealer.reviewedAt = new Date();
  dealer.rejectionReason = ['rejected', 'action_required'].includes(decision) ? (reason || '') : '';
  await dealer.save();
  await application.save();
  return application;
}

/** Record that an administrator opened the application for review. */
async function startReview(dealer, adminId) {
  const application = await getOrCreateApplication(dealer, { _id: dealer.user });
  if (!['submitted'].includes(application.status)) return application;
  if (!application.review?.startedAt) {
    const fromStatus = application.status;
    application.review = { ...(application.review || {}), startedAt: new Date() };
    application.status = 'under_review';
    dealer.verificationStatus = 'under_review';
    historyEntry('review_started', application, adminId, 'admin', {
      fromStatus,
      toStatus: 'under_review',
      message: 'Administrator opened the application for review.',
    });
    await dealer.save();
    await application.save();
  }
  return application;
}

module.exports = {
  SECTIONS,
  LEGACY_STATUS_MAP,
  DEALER_STATUS_MAP,
  getApplication,
  getForDealer,
  missingSections,
  saveSection,
  submit,
  adminDecide,
  startReview,
};
