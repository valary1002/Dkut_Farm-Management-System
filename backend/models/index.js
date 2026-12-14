const mongoose = require('mongoose')

const timestamps = { timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } }

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['ADMIN', 'STAFF', 'CUSTOMER'], default: 'CUSTOMER' },
  status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
  tokenVersion: { type: Number, default: 0 },
  deliveryAddress: String,
  deliveryLocation: { type: String, default: null },
  deliveryBuilding: { type: String, default: null },
  deliveryDestination: { type: String, default: null },
  universityAffiliation: { type: String, enum: ['MEMBER', 'EXTERNAL'], default: null },
  userCategory: { type: String, enum: ['STUDENT', 'STAFF'], default: null },
  staffCategory: { type: String, enum: ['ACADEMIC', 'NON_ACADEMIC'], default: null },
  universityIdNumber: { type: String, default: null, trim: true },
  avatarUrl: String,
  avatarPublicId: String,
  preferences: {
    emailNotifications: { type: Boolean, default: true },
  },
  favoriteProduceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Produce' }],
  passwordResetTokenHash: String,
  passwordResetExpiresAt: Date,
}, { ...timestamps, collection: 'users' })
userSchema.index({ userCategory: 1, universityIdNumber: 1 }, { unique: true, partialFilterExpression: { universityIdNumber: { $type: 'string' } }, name: 'user_category_university_id_unique' })

const produceSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  category: { type: String, required: true },
  description: { type: String, default: '' },
  specifications: { type: String, default: '' },
  image: { type: new mongoose.Schema({ url: String, publicId: String }, { _id: false }), default: undefined },
  images: [mongoose.Schema.Types.Mixed],
  photo: mongoose.Schema.Types.Mixed,
  picture: mongoose.Schema.Types.Mixed,
  secure_url: String,
  imageUrl: String,
  imagePublicId: String,
  isPublished: { type: Boolean, default: true },
  isDeleted: { type: Boolean, default: false },
  sellingPrice: { type: Number, required: true },
  unit: { type: String, default: 'kg' },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  inventory: {
    quantityAvailable: { type: Number, default: 0 },
    lowStockThreshold: { type: Number, default: 10 },
    updatedAt: Date,
  },
}, { ...timestamps, collection: 'produce' })
produceSchema.index({ isPublished: 1, category: 1, createdAt: -1 }, { name: 'published_category_created' })
produceSchema.index({ name: 'text' }, { name: 'produce_name_text' })

const casualJobSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
  activity: { type: String, required: true },
  workersRequired: { type: Number, required: true },
  endDate: String,
  requiredSkills: { type: [String], default: [] },
  dailyWage: { type: Number, required: true },
  deadline: String,
  startDate: { type: String, required: true },
  reportingTime: String,
  reportingInstructions: String,
  status: { type: String, enum: ['DRAFT', 'OPEN', 'CLOSED'], default: 'DRAFT' },
  isFilled: { type: Boolean, default: false },
  selectedWorkers: { type: Number, default: 0 },
  autoShortlistingComplete: { type: Boolean, default: false },
  autoShortlistingCompletedAt: Date,
  decisionsRunAt: Date,
  location: String,
  contact: String,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { ...timestamps, collection: 'casual_jobs' })

const applicationSchema = new mongoose.Schema({
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'CasualJob', required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fullName: String,
  email: String,
  phone: String,
  applicationMessage: String,
  skills: { type: [String], default: [] },
  experienceYears: { type: Number, default: 0 },
  availabilityStart: String,
  availabilityEnd: String,
  availabilityDates: { type: [String], default: [] },
  decisionReason: String,
  duplicateAttemptReasons: [{ at: Date, status: String, changedBy: String, reason: String }],
  score: Number,
  scoreBreakdown: mongoose.Schema.Types.Mixed,
  eligibleForAutomaticShortlisting: { type: Boolean, default: false },
  automationVersion: Number,
  shortlistedAt: Date,
  reportingDate: String,
  reportingTime: String,
  reportingLocation: String,
  reportingInstructions: String,
  confirmationStatus: { type: String, enum: ['PENDING', 'CONFIRMED', 'DECLINED', 'TIMED_OUT'] },
  confirmationDueAt: Date,
  confirmedAt: Date,
  waitlistPosition: Number,
  attendanceStatus: { type: String, enum: ['PRESENT', 'NO_SHOW', 'EXCUSED'] },
  attendanceNote: String,
  attendanceMarkedAt: Date,
  attendanceMarkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  exceptionReason: String,
  status: { type: String, enum: ['PENDING', 'SHORTLISTED', 'ACCEPTED', 'SELECTED', 'REJECTED', 'WITHDRAWN', 'WAITLISTED', 'NOT_SHORTLISTED'], default: 'PENDING' },
  statusHistory: [{
    status: { type: String, enum: ['PENDING', 'SHORTLISTED', 'ACCEPTED', 'SELECTED', 'REJECTED', 'WITHDRAWN', 'WAITLISTED', 'NOT_SHORTLISTED'] },
    changedAt: { type: Date, default: Date.now },
    changedBy: String,
    note: String,
  }],
  reviewNotes: String,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  appliedAt: { type: Date, default: Date.now },
}, { collection: 'job_applications' })
applicationSchema.index({ jobId: 1, customerId: 1 }, { unique: true })
applicationSchema.index({ jobId: 1, status: 1 }, { name: 'job_status' })
applicationSchema.index({ jobId: 1, automationVersion: 1, status: 1, score: -1, appliedAt: 1 }, { name: 'job_auto_rank' })
applicationSchema.index({ customerId: 1, attendanceStatus: 1 }, { name: 'customer_attendance_history' })

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, enum: ['application_selected', 'application_shortlisted', 'application_waitlisted', 'application_rejected', 'application_decision', 'order_status'] },
  decisionStatus: { type: String, enum: ['SHORTLISTED', 'WAITLISTED', 'REJECTED'] },
  title: { type: String, required: true },
  message: { type: String, required: true },
  relatedJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'CasualJob' },
  relatedApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application' },
  relatedOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  read: { type: Boolean, default: false },
}, { ...timestamps, collection: 'notifications' })
notificationSchema.index(
  { userId: 1, type: 1, relatedApplicationId: 1 },
  { unique: true, partialFilterExpression: { $or: [{ type: 'application_selected' }, { type: 'application_shortlisted' }, { type: 'application_waitlisted' }, { type: 'application_rejected' }], userId: { $exists: true }, relatedApplicationId: { $exists: true } }, name: 'notification_application_unique_v4' }
)
notificationSchema.index(
  { userId: 1, relatedApplicationId: 1 },
  { unique: true, partialFilterExpression: { type: 'application_decision', userId: { $exists: true }, relatedApplicationId: { $exists: true } }, name: 'notification_decision_unique_v1' }
)
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 }, { name: 'user_read_created' })

const orderSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  checkoutKey: String,
  orderNumber: String,
  phoneNumber: String,
  subtotalAmount: Number,
  deliveryFee: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true },
  paymentMethod: { type: String, enum: ['MPESA', 'CASH_ON_DELIVERY'], default: 'CASH_ON_DELIVERY' },
  status: { type: String, enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'], default: 'PENDING' },
  paymentStatus: { type: String, enum: ['PENDING', 'PAID', 'SUCCESS', 'FAILED', 'REFUND_PENDING', 'REFUNDED'], default: 'PENDING' },
  statusHistory: [{
    status: { type: String, enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] },
    changedAt: { type: Date, default: Date.now },
    changedBy: String,
    note: String,
  }],
  problemReported: { type: Boolean, default: false },
  problemNote: String,
  problemReportedAt: Date,
  confirmedAt: Date,
  confirmedBy: mongoose.Schema.Types.ObjectId,
  cashCollectedAt: Date,
  cashCollectedBy: mongoose.Schema.Types.ObjectId,
  outForDeliveryAt: Date,
  deliveredAt: Date,
  deliveryAddress: String,
  deliveryLocation: { type: String, enum: ['INSIDE_UNIVERSITY', 'GATE_A', 'GATE_B', 'BOMA', 'JUTMA', 'EMBASSY', 'KAHAWA', 'NYARIBO'] },
  deliveryBuilding: { type: String, enum: ['RC', 'SOE', 'SOB', null], default: null },
  deliveryDestination: String,
  items: [{ produceId: mongoose.Schema.Types.ObjectId, produceName: String, unit: String, quantityKg: Number, unitPrice: Number, subtotal: Number, imageUrl: String }],
}, { ...timestamps, collection: 'orders' })
orderSchema.index(
  { customerId: 1, checkoutKey: 1 },
  { unique: true, partialFilterExpression: { checkoutKey: { $type: 'string' } }, name: 'customer_checkout_key_unique' }
)
orderSchema.index({ paymentStatus: 1, createdAt: -1 }, { name: 'payment_status_created_desc' })
orderSchema.index({ customerId: 1, createdAt: -1 }, { name: 'customer_created_desc' })

const paymentSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  amount: { type: Number, required: true },
  paymentMethod: { type: String, default: 'MPESA' },
  status: { type: String, enum: ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'REFUND_PENDING'], default: 'PENDING' },
  providerReference: String,
  checkoutRequestId: String,
  merchantRequestId: String,
  requestedAt: Date,
  lastQueryAt: Date,
  paidAt: Date,
  phoneNumber: String,
  transactionDate: Date,
  confirmedBy: mongoose.Schema.Types.ObjectId,
  providerResultCode: Number,
  providerResultDescription: String,
  receiptNumber: String,
}, { ...timestamps, collection: 'payments' })
paymentSchema.index({ orderId: 1, createdAt: -1 })
paymentSchema.index({ checkoutRequestId: 1 }, { sparse: true, name: 'checkout_request_id' })

const deliverySchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
  deliveryAddress: { type: String, required: true },
  deliveryDestination: String,
  deliveryStatus: { type: String, enum: ['PENDING', 'SCHEDULED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'], default: 'PENDING' },
  assignedTo: String,
  scheduledAt: Date,
  deliveredAt: Date,
}, { ...timestamps, collection: 'deliveries' })

module.exports = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Produce: mongoose.models.Produce || mongoose.model('Produce', produceSchema),
  CasualJob: mongoose.models.CasualJob || mongoose.model('CasualJob', casualJobSchema),
  Application: mongoose.models.Application || mongoose.model('Application', applicationSchema),
  Notification: mongoose.models.Notification || mongoose.model('Notification', notificationSchema),
  Order: mongoose.models.Order || mongoose.model('Order', orderSchema),
  Payment: mongoose.models.Payment || mongoose.model('Payment', paymentSchema),
  Delivery: mongoose.models.Delivery || mongoose.model('Delivery', deliverySchema),
}
