const { z } = require('zod');

const BUSINESS_TYPES = [
  'Authorized Dealer', 'Independent Dealer', 'Dealership Group', 'Multi-brand Dealer',
  'Individual dealership', 'Partnership', 'Private limited company', 'Sole proprietorship',
];

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');
const PURCHASE_STATUSES = ['initiated', 'pending_dealer_confirmation', 'confirmed', 'evidence_submitted', 'under_verification', 'verified', 'completed', 'cancelled'];
const idParam = z.object({ id: objectId });
const groupIdParam = z.object({ groupId: objectId });
const email = z.string().trim().toLowerCase().email('Invalid email address').max(200);
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');
const phone = z.string().trim().min(7, 'Invalid phone number').max(20);
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
};

/* ------------------------------- auth ------------------------------- */
const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name is required').max(120),
    email,
    password,
    role: z.enum(['buyer', 'dealer']).default('buyer'),
    phone: phone.optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    businessName: z.string().trim().max(140).optional(),
    businessType: z.enum(BUSINESS_TYPES).optional(),
    address: z
      .object({
        line1: z.string().trim().min(2).max(200),
        line2: z.string().trim().max(200).optional(),
        city: z.string().trim().min(1).max(80),
        state: z.string().trim().min(1).max(80),
        pincode: z.string().trim().min(4).max(10),
      })
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.role === 'dealer') {
      if (!val.businessName || val.businessName.trim().length < 2) {
        ctx.addIssue({ code: 'custom', path: ['businessName'], message: 'Business name is required for dealers' });
      }
      if (!val.phone) {
        ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Phone is required for dealers' });
      }
      if (!val.address) {
        ctx.addIssue({ code: 'custom', path: ['address'], message: 'Business address is required for dealers' });
      }
    }
  });

const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required') });
const forgotPasswordSchema = z.object({ email });
const resetPasswordSchema = z.object({ token: z.string().min(10), password });
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});
const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: phone.optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  avatar: z.object({ url: z.string(), publicId: z.string().optional() }).optional(),
  cnicImage: z.object({ url: z.string(), publicId: z.string().optional() }).optional(),
});

/* ----------------------------- catalog ------------------------------ */
const createManufacturerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  logo: z.string().max(500).optional(),
  country: z.string().trim().max(60).optional(),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
const updateManufacturerSchema = createManufacturerSchema.partial();
const manufacturerQuerySchema = z.object({
  ...pagination,
  search: z.string().trim().max(120).optional(),
  featured: z.coerce.boolean().optional(),
  status: z.string().trim().max(20).optional(),
});

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);

const createVehicleSchema = z.object({
  manufacturer: z.preprocess((v) => (v === '' || v === null ? undefined : v), objectId.optional()),
  model: z.string().trim().max(80).optional(),
  variant: z.string().trim().max(120).optional(),
  year: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1990).max(2100).optional()),
  bodyType: z.preprocess(emptyToUndefined, z.enum(['Hatchback', 'Sedan', 'SUV', 'MUV', 'Coupe', 'Convertible', 'Pickup', 'Van']).optional()),
  fuelType: z.preprocess(emptyToUndefined, z.enum(['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid']).optional()),
  transmission: z.preprocess(emptyToUndefined, z.enum(['Manual', 'Automatic', 'AMT']).optional()),
  exShowroomPrice: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  seats: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(12).optional()),
  engine: z.string().max(80).optional(),
  mileage: z.string().max(60).optional(),
  power: z.string().max(60).optional(),
  colors: z.array(z.string().max(40)).optional(),
  features: z.array(z.string().max(120)).optional(),
  images: z
    .array(
      z.object({
        url: z.string().url('Invalid image URL'),
        publicId: z.string().optional(),
      })
    )
    .optional(),
  isFeatured: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
const updateVehicleSchema = createVehicleSchema.partial();

const vehicleQuerySchema = z.object({
  ...pagination,
  search: z.string().trim().max(120).optional(),
  manufacturer: z.preprocess((v) => (v === '' || v === null ? undefined : v), objectId.optional()),
  bodyType: z.string().optional(),
  fuelType: z.string().optional(),
  transmission: z.string().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  seats: z.coerce.number().int().min(1).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'popular']).default('newest'),
  status: z.string().trim().max(20).optional(),
  featured: z.coerce.boolean().optional(),
});

/* ----------------------------- wishlist ----------------------------- */
const wishlistAddSchema = z.object({
  vehicle: objectId,
  note: z.string().max(500).optional(),
});

/* ------------------------------ groups ------------------------------ */
const groupCreateSchema = z.object({
  vehicle: objectId,
  title: z.string().trim().min(6, 'Title must be at least 6 characters').max(140),
  description: z.string().trim().max(1200).optional(),
  targetSize: z.coerce.number().int().min(5).max(50).default(10),
  joinDeadline: z.coerce.date().refine((d) => d.getTime() > Date.now(), 'Join deadline must be in the future'),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
});
const groupQuerySchema = z.object({
  ...pagination,
  status: z.string().optional(),
  vehicle: objectId.optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  compatible: z.coerce.boolean().optional(),
  sort: z.enum(['newest', 'urgent', 'progress']).default('newest'),
});
const groupMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  type: z.enum(['message', 'announcement']).default('message'),
});
const selectDealSchema = z.object({
  offer: objectId,
});

/* ------------------------------ offers ------------------------------ */
const optionalMoney = z.coerce.number().min(0).optional();
const offerFields = z.object({
  pricePerUnit: z.coerce.number().min(1, 'Price is required'),
  discount: z.coerce.number().min(0).default(0),
  finalPrice: z.coerce.number().min(1, 'Final price is required'),
  onRoadPrice: z.coerce.number().min(0).optional(),
  deliveryDays: z.coerce.number().int().min(0).max(365),
  validityDays: z.coerce.number().int().min(1).max(90).default(7),
  warranty: z.string().max(200).optional(),
  freeServices: z.string().max(200).optional(),
  extras: z.array(z.string().max(140)).optional(),
  termsAndConditions: z.string().max(4000).optional(),
  message: z.string().max(1000).optional(),
  // ---- extended commercial quotation fields (all optional; nothing invented) ----
  // PKR is the platform standard; other codes are rejected rather than
  // relabelled, so no purchase or invoice can inherit a mislabelled amount.
  currency: z.enum(['PKR']).default('PKR'),
  priceType: z.enum(['cash', 'financing', 'other', 'unspecified']).optional(),
  listPrice: optionalMoney,
  originalPrice: optionalMoney,
  discountPercentage: z.coerce.number().min(0).max(100).optional(),
  bookingAmount: optionalMoney,
  taxes: optionalMoney,
  registrationCharges: optionalMoney,
  insuranceCharges: optionalMoney,
  deliveryCharges: optionalMoney,
  otherMandatoryCharges: optionalMoney,
  optionalCharges: optionalMoney,
  totalPayable: optionalMoney,
  priceInclusions: z.string().max(2000).optional(),
  priceExclusions: z.string().max(2000).optional(),
  availability: z.enum(['in_stock', 'limited_stock', 'factory_order', 'booking_required', 'awaiting_manufacturer_confirmation', 'unavailable', 'unspecified']).optional(),
  estimatedDeliveryTimeframe: z.string().max(200).optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  deliveryLocation: z.string().max(200).optional(),
  deliveryMethod: z.string().max(200).optional(),
  availabilityConfirmationDate: z.coerce.date().optional(),
  deliveryConditions: z.string().max(2000).optional(),
  paymentTerms: z.string().max(2000).optional(),
  paymentMilestones: z.string().max(2000).optional(),
  acceptedPaymentMethods: z.array(z.string().max(80)).optional(),
  remainingPaymentRequirements: z.string().max(2000).optional(),
  financingAvailability: z.string().max(200).optional(),
  financingConditions: z.string().max(2000).optional(),
  manufacturerWarranty: z.string().max(200).optional(),
  dealerWarranty: z.string().max(200).optional(),
  warrantyDuration: z.string().max(200).optional(),
  warrantyExclusions: z.string().max(2000).optional(),
  servicePackage: z.string().max(2000).optional(),
  maintenanceInclusions: z.string().max(2000).optional(),
  roadsideAssistance: z.string().max(200).optional(),
  additionalBenefits: z.string().max(2000).optional(),
  minimumGroupSize: z.coerce.number().int().min(0).optional(),
  maximumGroupSize: z.coerce.number().int().min(0).optional(),
  priceChangeConditions: z.string().max(2000).optional(),
  cancellationConditions: z.string().max(2000).optional(),
  dealerSpecificConditions: z.string().max(2000).optional(),
});
const priceConsistency = (v) => v.finalPrice <= v.pricePerUnit;
const offerCreateSchema = offerFields.refine(priceConsistency, {
  path: ['finalPrice'],
  message: 'Final price cannot exceed price per unit',
});
const offerReviseSchema = offerFields
  .extend({ changeReason: z.string().max(500).optional() })
  .refine(priceConsistency, { path: ['finalPrice'], message: 'Final price cannot exceed price per unit' });
const offerQuerySchema = z.object({
  ...pagination,
  status: z.string().optional(),
  group: objectId.optional(),
});
const dealerDealsQuerySchema = z.object({
  ...pagination,
  limit: z.coerce.number().int().min(1).max(50).default(12),
  status: z.enum(['all', 'deal_selected', 'completed', 'needs_action', 'closed', 'cancelled', 'no_deal', 'expired']).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'deadline', 'value_desc', 'needs_action']).default('newest'),
});

/* ---------------------- dealer opportunity marketplace ---------------------- */
const booleanQuery = z.preprocess(
  (v) => (v === undefined || v === null || v === '' ? undefined : typeof v === 'string' ? ['true', '1', 'yes'].includes(v.toLowerCase()) : Boolean(v)),
  z.boolean().optional()
);
/** My Quotations: server-side search, status filter and sorting. */
const dealerOfferQuerySchema = z.object({
  ...pagination,
  status: z.enum(['all', 'active', 'selected', 'not_selected', 'withdrawn', 'expired', 'closed']).default('all'),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'oldest', 'price_high', 'price_low', 'revised']).default('newest'),
});

const eligibleQuerySchema = z.object({
  view: z.enum(['active', 'closed', 'saved']).default('active'),
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  brand: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  // The catalog has no new/used field; model year is the honest condition signal.
  condition: z.enum(['current_year', 'older']).optional(),
  status: z.enum(['open', 'closing_soon', 'quoted', 'new']).optional(),
  newOnly: booleanQuery,
  quotedOnly: booleanQuery,
  sort: z.enum(['newest', 'oldest', 'closing_soon', 'quantity']).default('newest'),
});

const ADMIN_QUOTATION_STATUSES = ['active', 'expired', 'withdrawn', 'selected', 'not_selected'];
const adminQuotationQuerySchema = z.object({
  ...pagination,
  search: z.string().trim().max(200).optional(),
  status: z.enum(ADMIN_QUOTATION_STATUSES).optional(),
  flagged: z.coerce.boolean().optional(),
  dealerVerification: z.enum(['unverified', 'pending', 'verified', 'rejected', 'suspended']).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  model: z.string().trim().max(120).optional(),
  variant: z.string().trim().max(120).optional(),
  priceMin: z.coerce.number().min(0).optional(),
  priceMax: z.coerce.number().min(0).optional(),
  submittedFrom: z.coerce.date().optional(),
  submittedTo: z.coerce.date().optional(),
  validityFrom: z.coerce.date().optional(),
  validityTo: z.coerce.date().optional(),
  deliveryMin: z.coerce.number().int().min(0).optional(),
  deliveryMax: z.coerce.number().int().min(0).max(365).optional(),
  deliveryTimeframe: z.string().trim().max(200).optional(),
  groupStatus: z.string().trim().max(40).optional(),
  location: z.string().trim().max(120).optional(),
  activeBuyingGroups: z.coerce.boolean().optional(),
  groupId: objectId.optional(),
  dealer: objectId.optional(),
});
const adminFlagSchema = z.object({
  category: z.string().trim().min(1, 'Flag category is required').max(120),
  reason: z.string().trim().min(3, 'A detailed explanation is required').max(2000),
});
const adminFlagResolveSchema = z.object({
  resolutionNotes: z.string().trim().min(1, 'Resolution notes are required').max(2000),
});
const adminOfferWithdrawSchema = z.object({
  reason: z.string().trim().min(3, 'A withdrawal reason is required').max(1000),
  confirm: z.literal(true, { errorMap: () => ({ message: 'Explicit confirmation is required' }) }),
});

/* ------------------------------ voting ------------------------------ */
const voteSchema = z.object({ offer: objectId });

/* ----------------------------- purchases ---------------------------- */
const purchaseInitiateSchema = z.object({
  offer: objectId,
  dealerNote: z.string().max(1000).optional(),
});
const purchaseEvidenceSchema = z.object({
  note: z.string().max(500).optional(),
  documentType: z
    .enum(['sales_receipt', 'payment_receipt', 'bank_transfer', 'delivery_document', 'signed_agreement', 'other'])
    .optional(),
  description: z.string().trim().max(1000).optional(),
});
const purchaseStatusUpdateSchema = z.object({
  status: z.enum(['under_verification', 'verified']),
  note: z.string().max(1000).optional(),
});
const purchaseCancelSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
const purchaseDecisionReasonSchema = z.object({
  reason: z.string().trim().min(3, 'A reason is required').max(1000),
  note: z.string().max(2000).optional(),
});
const purchaseAdjustmentSchema = z.object({
  amount: z.coerce.number().positive('Adjustment amount must be positive'),
  reason: z.string().trim().min(3, 'A reason is required').max(1000),
});
const adminPurchaseInitiateSchema = z.object({
  groupId: objectId,
  offerId: objectId,
  buyerId: objectId,
  note: z.string().max(1000).optional(),
});
const adminPurchaseQuerySchema = z.object({
  ...pagination,
  status: z.enum(PURCHASE_STATUSES).optional(),
  search: z.string().trim().max(200).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(['createdAt', 'totalAmount', 'status']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

/* -------------------------- reviews / reports ----------------------- */
const createReviewSchema = z
  .object({
    targetType: z.enum(['dealer', 'vehicle']),
    dealer: objectId.optional(),
    vehicle: objectId.optional(),
    group: objectId.optional(),
    rating: z.coerce.number().int().min(1).max(5),
    title: z.string().max(140).optional(),
    comment: z.string().trim().min(5).max(2000),
  })
  .superRefine((value, ctx) => {
    const field = value.targetType === 'dealer' ? 'dealer' : 'vehicle';
    if (!value[field]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: `${field} is required` });
  });
const createReportSchema = z.object({
  targetType: z.enum(['dealer', 'vehicle', 'group', 'offer', 'user', 'purchase']),
  targetId: objectId,
  reason: z.enum(['fraud', 'misleading_information', 'harassment', 'quality_issue', 'payment_issue', 'other']),
  description: z.string().trim().min(10).max(3000),
});
const moderationSchema = z.object({
  status: z.enum(['approved', 'rejected', 'resolved', 'dismissed', 'investigating', 'open']),
  reason: z.string().max(1000).optional(),
});
const updateReviewSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5).optional(),
    title: z.string().max(140).optional(),
    comment: z.string().trim().min(5).max(2000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No fields to update' });
const reportUpdateSchema = z
  .object({
    status: z.enum(['open', 'investigating', 'resolved', 'dismissed']),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (['resolved', 'dismissed'].includes(value.status) && !value.reason) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A resolution note is required when closing a report' });
    }
  });

/* --------------------------- dealer / admin ------------------------- */
const dealerVerificationSchema = z.object({
  businessName: z.string().trim().min(2).max(140),
  businessType: z.enum(BUSINESS_TYPES),
  gstin: z.string().trim().max(20).optional(),
  phone: phone,
  address: z.object({
    line1: z.string().trim().min(2).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(80),
    state: z.string().trim().min(1).max(80),
    pincode: z.string().trim().min(4).max(10),
    country: z.string().trim().max(60).optional(),
  }),
  serviceAreas: z.array(z.string().max(80)).optional(),
  yearsInBusiness: z.coerce.number().int().min(0).max(150).optional(),
  website: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
});

/* --- information-based dealer verification (five-stage onboarding) --- */
const pakistaniPhone = z.string().trim()
  .min(7, 'Enter a valid phone number')
  .max(20, 'Phone number is too long')
  .regex(/^[0-9+\-()\s]+$/, 'Use digits, spaces, +, - or brackets only');
const cnic = z.string().trim()
  .regex(/^(?:\d{5}-\d{7}-\d{1}|\d{13})$/, 'CNIC must be in the format 12345-1234567-1');
const optionalUrl = z.string().trim().max(200).refine(
  (v) => !v || /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v) || /^www\.[^\s.]+\.[^\s]+$/i.test(v),
  'Enter a valid website URL'
);
const commaList = (label, max = 500, required = false) => z.string().trim().max(max).refine(
  (v) => (required ? v.split(',').map((s) => s.trim()).filter(Boolean).length > 0 : !v || v.split(',').map((s) => s.trim()).filter(Boolean).length > 0),
  `Enter at least one ${label}`
);

const identitySectionSchema = z.object({
  legalName: z.string().trim().min(2, 'Legal business name is required').max(140),
  displayName: z.string().trim().min(2, 'Public dealership name is required').max(140),
  businessType: z.enum(BUSINESS_TYPES, { errorMap: () => ({ message: 'Choose a valid business type' }) }),
  registrationType: z.string().trim().max(60).default(''),
  registrationNumber: z.string().trim().max(60).default(''),
  yearEstablished: z.coerce.number().int().min(1800, 'Enter a valid year').max(2100),
  phone: pakistaniPhone,
  email: z.string().trim().toLowerCase().email('Enter a valid business email').max(200),
  website: optionalUrl.default(''),
});

const representativeSectionSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  designation: z.string().trim().min(2, 'Designation is required').max(80),
  cnic,
  contactNumber: pakistaniPhone,
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
});

const addressSectionSchema = z.object({
  line1: z.string().trim().min(3, 'Address line 1 is required').max(200),
  line2: z.string().trim().max(200).default(''),
  city: z.string().trim().min(1, 'City is required').max(80),
  state: z.string().trim().min(1, 'State / province is required').max(80),
  postalCode: z.string().trim().min(3, 'Postal code is required').max(10),
  country: z.string().trim().min(2).max(60).default('Pakistan'),
  serviceAreas: commaList('service area').default(''),
  showroomInfo: z.string().trim().max(500).default(''),
});

const operationsSectionSchema = z.object({
  description: z.string().trim().min(20, 'Describe your dealership in at least 20 characters').max(2000),
  yearsInBusiness: z.coerce.number().int().min(0).max(150),
  dealershipType: z.string().trim().min(2, 'Dealership type is required').max(80),
  specialization: z.string().trim().min(2, 'Specialization is required').max(200),
  vehicleCategories: commaList('vehicle category', 500, true),
  brands: commaList('brand', 500, true),
  serviceAreas: commaList('service area').default(''),
  showroomInfo: z.string().trim().max(500).default(''),
  operatingHours: z.string().trim().max(200).default(''),
});

const verificationSectionSchema = z.object({
  section: z.enum(['identity', 'representative', 'address', 'operations']),
  data: z.record(z.any()),
});

const verificationSubmitSchema = z.object({
  confirmAccurate: z.literal(true, { errorMap: () => ({ message: 'Please confirm the information is accurate' }) }),
});

const dealerSettingsSchema = z.object({
  notifications: z.object({
    groups: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
    quotations: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
    purchases: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
    confirmations: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
    verification: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
    announcements: z.object({ inApp: z.boolean(), email: z.boolean() }).partial(),
  }).partial().optional(),
  preferences: z.object({
    language: z.string().trim().max(20).optional(),
    timezone: z.string().trim().max(60).optional(),
    dateFormat: z.string().trim().max(30).optional(),
    timeFormat: z.enum(['12h', '24h']).optional(),
    currency: z.string().trim().max(10).optional(),
    density: z.enum(['comfortable', 'compact']).optional(),
  }).partial().optional(),
}).refine((v) => v.notifications || v.preferences, { message: 'No settings provided' });

const accountRequestSchema = z.object({
  type: z.enum(['deactivation', 'deletion']),
  reason: z.string().trim().min(10, 'Please explain your request (at least 10 characters)').max(500),
  confirm: z.literal(true, { errorMap: () => ({ message: 'Confirmation is required' }) }),
});

const verificationDecisionSchema = z.object({
  decision: z.enum([
    'verified', 'rejected', 'suspended', 'pending', 'unverified',
    'under_review', 'action_required', 'expired',
  ]),
  reason: z.string().trim().max(1000).optional(),
  section: z.string().trim().max(40).optional(),
}).superRefine((value, ctx) => {
  if (['rejected', 'action_required'].includes(value.decision) && (!value.reason || value.reason.trim().length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A clear reason is required for this decision' });
  }
});
const adminDealerUpdateSchema = z.object({
  businessName: z.string().trim().min(2).max(140).optional(),
});
const adminUserUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  role: z.enum(['buyer', 'dealer', 'admin']).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  verificationStatus: z.enum(['unverified', 'pending', 'verified', 'rejected', 'suspended']).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});
const userQuerySchema = z.object({
  ...pagination,
  role: z.enum(['buyer', 'dealer', 'admin']).optional(),
  isActive: z.coerce.boolean().optional(),
  search: z.string().max(120).optional(),
});
const settingsUpdateSchema = z.object({
  settings: z.array(
    z.object({
      key: z.string().min(1).max(120),
      value: z.union([z.string(), z.number(), z.boolean()]),
    })
  ).min(1),
});

/* ------------------------- advance payments -------------------------- */
const dealerAdvanceSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    // null means "use the platform default"; admin cap is enforced server-side.
    percent: z.union([z.null(), z.coerce.number().min(0).max(100)]).optional(),
    bankName: z.string().trim().max(120).optional(),
    accountHolderName: z.string().trim().max(140).optional(),
    accountNumber: z.string().trim().max(60).optional(),
    iban: z.string().trim().max(80).optional(),
    paymentInstructions: z.string().trim().max(1000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'No settings provided' });

const advanceEvidenceSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

const advanceVerificationSchema = z
  .object({
    decision: z.enum(['verified', 'rejected']),
    note: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === 'rejected' && !value.note) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'A rejection reason is required' });
    }
  });
const billingStatusSchema = z.object({ status: z.enum(['pending', 'paid', 'cancelled']) });
const adminCancelSchema = z.object({ reason: z.string().trim().min(3, 'A cancellation reason of at least 3 characters is required').max(500) });

const handoverDetailsSchema = z.object({
  color: z.string().trim().max(60).optional(),
  chassisNumber: z.string().trim().max(80).optional(),
  engineNumber: z.string().trim().max(80).optional(),
  expectedDate: z.string().trim().max(40).optional(),
  contactPerson: z.string().trim().max(120).optional(),
  instructions: z.string().trim().max(1000).optional(),
  requiredDocuments: z.string().trim().max(500).optional(),
});

const dealerDeliveredSchema = z.object({
  actualDeliveryDate: z.string().trim().max(30).optional(),
  actualDeliveryTime: z.string().trim().max(30).optional(),
  handoverNotes: z.string().trim().max(1000).optional(),
});

const buyerConfirmDeliverySchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

const buyerDisputeDeliverySchema = z.object({
  statement: z.string().trim().min(5, 'Please provide a clear explanation (at least 5 characters)').max(2000),
});

const resolveDisputeSchema = z.object({
  decision: z.enum(['uphold_buyer', 'uphold_dealer', 'reopen_handover', 'cancel_purchase']),
  reason: z.string().trim().min(5, 'A detailed resolution reason is required').max(2000),
});

const agreementReviseSchema = z.object({
  reason: z.string().trim().min(3, 'A revision reason is required').max(500),
});

const remainingPaymentSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  paymentMethod: z.enum(['bank_transfer', 'cash', 'cheque', 'online', 'other']).default('bank_transfer'),
  transactionReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const purchaseArchiveSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .default({});

const paymentVerifySchema = z
  .object({
    decision: z.enum(['verified', 'rejected']),
    note: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'rejected' && (!v.note || v.note.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'A rejection reason of at least 3 characters is required' });
    }
  });

/* --------------------- admin group management --------------------- */
const { GROUP_STATUS } = require('../models/Group');
const { canonicalStatus } = require('./groupStatus');
const adminGroupQuerySchema = z.object({
  ...pagination,
  status: z.preprocess((v) => {
    if (v === '' || v === null || v === undefined) return undefined;
    return canonicalStatus(v);
  }, z.enum(GROUP_STATUS).optional()),
  search: z.string().trim().max(120).optional(),
});
const adminGroupUpdateSchema = z
  .object({
    title: z.string().trim().min(6, 'Title must be at least 6 characters').max(140).optional(),
    description: z.string().trim().max(1200).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    joinDeadline: z.coerce.date().optional(),
    expectedPurchaseTimeframe: z.string().trim().max(200).optional(),
    targetSize: z.coerce.number().int().min(1, 'Target membership must be at least 1').optional(),
    minMembers: z.coerce.number().int().min(1, 'Minimum membership must be at least 1').optional(),
    maxCapacity: z.coerce.number().int().min(1, 'Maximum capacity must be at least 1').optional(),
    maxCapacityUnlimited: z.boolean().optional(),
    additionalRequirements: z.string().trim().max(1200).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'No editable fields provided' });

module.exports = {
  objectId,
  idParam,
  groupIdParam,
  email,
  password,
  pagination,
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  createManufacturerSchema,
  updateManufacturerSchema,
  manufacturerQuerySchema,
  createVehicleSchema,
  updateVehicleSchema,
  vehicleQuerySchema,
  wishlistAddSchema,
  groupCreateSchema,
  groupQuerySchema,
  groupMessageSchema,
  selectDealSchema,  offerCreateSchema,
  offerReviseSchema,
  offerQuerySchema,
  dealerOfferQuerySchema,
  eligibleQuerySchema,
  dealerDealsQuerySchema,
  adminQuotationQuerySchema,
  adminFlagSchema,
  adminFlagResolveSchema,
  adminOfferWithdrawSchema,
  voteSchema,
  purchaseInitiateSchema,
  purchaseEvidenceSchema,
  purchaseStatusUpdateSchema,
  purchaseCancelSchema,
  purchaseDecisionReasonSchema,
  purchaseAdjustmentSchema,
  adminPurchaseInitiateSchema,
  adminPurchaseQuerySchema,
  createReviewSchema,
  createReportSchema,
  moderationSchema,
  updateReviewSchema,
  reportUpdateSchema,
  dealerVerificationSchema,
  BUSINESS_TYPES,
  identitySectionSchema,
  representativeSectionSchema,
  addressSectionSchema,
  operationsSectionSchema,
  verificationSectionSchema,
  verificationSubmitSchema,
  dealerSettingsSchema,
  accountRequestSchema,
  verificationDecisionSchema,
  adminUserUpdateSchema,
  adminDealerUpdateSchema,
  userQuerySchema,
  settingsUpdateSchema,
  dealerAdvanceSettingsSchema,
  advanceEvidenceSchema,
  advanceVerificationSchema,
  billingStatusSchema,
  adminCancelSchema,
  adminGroupQuerySchema,
  adminGroupUpdateSchema,
  handoverDetailsSchema,
  dealerDeliveredSchema,
  buyerConfirmDeliverySchema,
  buyerDisputeDeliverySchema,
  resolveDisputeSchema,
  agreementReviseSchema,
  remainingPaymentSchema,
  paymentVerifySchema,
  purchaseArchiveSchema,
};
