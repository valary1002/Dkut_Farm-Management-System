const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('./mongo')
const { invalidateDashboardCache } = require('./dashboardCache')
const { AUTOMATION_VERSION, MINIMUM_SCORE, rankApplications, reserveCountFor, scoreApplication } = require('./automaticShortlisting')

const CONFIRMATION_HOURS = 24
const lockDurationMs = 5 * 60 * 1000

function reportingDateFor(job) {
  return String(job.startDate || '')
}

function pendingApplicationFilter(application) {
  return {
    _id: application._id,
    status: 'PENDING',
    ...(application.automationVersion === undefined ? { automationVersion: { $exists: false } } : { automationVersion: AUTOMATION_VERSION }),
  }
}

function decisionNotification(application, job) {
  if (application.status === 'SHORTLISTED') {
    const time = job.reportingTime || job.time || 'the scheduled time'
    const location = job.location || 'the specified location'
    return {
      type: 'application_decision',
      decisionStatus: 'SHORTLISTED',
      title: `Selected for ${job.title}`,
      message: `You have been selected for ${job.title}. Report on ${job.startDate || 'the scheduled date'} at ${time}, ${location}.`,
    }
  }
  if (application.status === 'WAITLISTED') {
    return { type: 'application_decision', decisionStatus: 'WAITLISTED', title: `Waiting list for ${job.title}`, message: `You are on the waiting list for ${job.title}; we'll notify you if a place opens.` }
  }
  return { type: 'application_decision', decisionStatus: 'REJECTED', title: `Application update for ${job.title}`, message: `Your application for ${job.title} was not successful this time.` }
}

async function upsertDecisionNotification(db, application, job, now) {
  const notification = decisionNotification(application, job)
  await db.collection('notifications').updateOne(
    { userId: application.customerId, type: 'application_decision', relatedApplicationId: application._id },
    {
      $set: {
        userId: application.customerId,
        ...notification,
        relatedJobId: job._id,
        relatedApplicationId: application._id,
        read: false,
        updatedAt: now,
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true }
  )
}

async function historyFor(db, customerId) {
  const [completed, noShows] = await Promise.all([
    db.collection('job_applications').countDocuments({ customerId, attendanceStatus: 'PRESENT' }),
    db.collection('job_applications').countDocuments({ customerId, attendanceStatus: 'NO_SHOW' }),
  ])
  return { completed, noShows }
}

async function historiesFor(db, customerIds) {
  const ids = [...new Map(customerIds.filter(Boolean).map((id) => [String(id), id])).values()]
  if (!ids.length) return new Map()
  const rows = await db.collection('job_applications').aggregate([
    { $match: { customerId: { $in: ids }, attendanceStatus: { $in: ['PRESENT', 'NO_SHOW'] } } },
    { $group: {
      _id: '$customerId',
      completed: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'PRESENT'] }, 1, 0] } },
      noShows: { $sum: { $cond: [{ $eq: ['$attendanceStatus', 'NO_SHOW'] }, 1, 0] } },
    } },
  ]).toArray()
  return new Map(rows.map((row) => [String(row._id), { completed: row.completed, noShows: row.noShows }]))
}

async function scoreNewApplication(applicationId) {
  const id = toObjectId(applicationId)
  if (!id) throw Object.assign(new Error('Invalid application id'), { statusCode: 400 })
  const db = getDatabase()
  const application = await db.collection('job_applications').findOne({ _id: id, automationVersion: AUTOMATION_VERSION, status: 'PENDING' })
  if (!application) return null
  const job = await db.collection('casual_jobs').findOne({ _id: application.jobId })
  if (!job) throw Object.assign(new Error('Job not found'), { statusCode: 404 })
  const history = await historyFor(db, application.customerId)
  const scored = scoreApplication(application, job, history)
  if (job.autoShortlistingLockUntil) {
    scored.eligible = false
    scored.decisionReason = 'Job already filled or closed'
    scored.eligibilityReasons.unshift(scored.decisionReason)
    scored.scoreBreakdown.eligible = false
    scored.scoreBreakdown.eligibilityReasons = scored.eligibilityReasons
  }
  const gateReason = scored.eligibilityReasons.find((reason) => reason !== 'Did not meet the minimum score')
  const nextStatus = gateReason ? 'REJECTED' : 'PENDING'
  const updated = await db.collection('job_applications').findOneAndUpdate(
    { _id: id, automationVersion: AUTOMATION_VERSION, status: 'PENDING' },
    {
      $set: { score: scored.score, scoreBreakdown: scored.scoreBreakdown, eligibleForAutomaticShortlisting: scored.eligible, decisionReason: gateReason || null, status: nextStatus, scoredAt: new Date(), updatedAt: new Date() },
      ...(gateReason ? { $push: { statusHistory: { status: 'REJECTED', changedAt: new Date(), changedBy: 'system', note: gateReason } } } : {}),
    },
    { returnDocument: 'after', includeResultMetadata: false }
  )
  if (gateReason && updated) await upsertDecisionNotification(db, updated, job, new Date())
  return { ...scored, status: updated?.status || 'PENDING', decisionReason: gateReason || scored.decisionReason || '' }
}

async function markApplication(db, application, nextStatus, job, options = {}) {
  const now = new Date()
  const changes = {
    status: nextStatus,
    automationVersion: AUTOMATION_VERSION,
    reportingDate: reportingDateFor(job),
    reportingTime: job.reportingTime || '',
    reportingLocation: job.location || '',
    reportingInstructions: job.reportingInstructions || '',
    decisionReason: options.decisionReason || null,
    updatedAt: now,
    ...(nextStatus === 'SHORTLISTED' ? {
      shortlistedAt: now,
      confirmationStatus: 'PENDING',
      confirmationDueAt: new Date(now.getTime() + CONFIRMATION_HOURS * 60 * 60 * 1000),
    } : {}),
    ...(options.waitlistPosition ? { waitlistPosition: options.waitlistPosition } : {}),
  }
  const result = await db.collection('job_applications').findOneAndUpdate(
    pendingApplicationFilter(application),
    { $set: changes, $push: { statusHistory: { status: nextStatus, changedAt: now, changedBy: 'system', note: options.note || 'Automatic shortlist decision' } } },
    { returnDocument: 'after', includeResultMetadata: false }
  )
  return result || null
}

async function finalizeJob(jobId) {
  const id = toObjectId(jobId)
  if (!id) return { finalized: false, reason: 'invalid-job-id' }
  const db = getDatabase()
  const now = new Date()
  const lockUntil = new Date(now.getTime() + lockDurationMs)
  const claim = await db.collection('casual_jobs').findOneAndUpdate(
    {
      _id: id,
      autoShortlistingComplete: { $ne: true },
      decisionsRunAt: { $exists: false },
      $and: [
        { $or: [{ status: 'OPEN', isFilled: { $ne: true } }, { status: 'CLOSED' }, { isFilled: true }] },
        { $or: [{ autoShortlistingLockUntil: { $exists: false } }, { autoShortlistingLockUntil: { $lte: now } }] },
      ],
    },
    { $set: { autoShortlistingLockUntil: lockUntil } },
    { returnDocument: 'after', includeResultMetadata: false }
  )
  const job = claim && (claim.value || claim)
  if (!job) return { finalized: false, reason: 'already-claimed-or-complete' }

  try {
    const hasDeadline = Boolean(String(job.deadline || '').trim())
    const deadline = hasDeadline ? new Date(`${job.deadline}T23:59:59.999Z`) : null
    const closedOrFilled = job.status !== 'OPEN' || job.isFilled === true
    if (hasDeadline && (Number.isNaN(deadline.getTime()) || deadline > now) && !closedOrFilled) return { finalized: false, reason: 'deadline-not-reached' }
    const applications = db.collection('job_applications')
    const candidates = await applications.find({ jobId: id, status: 'PENDING', $or: [{ automationVersion: AUTOMATION_VERSION }, { automationVersion: { $exists: false } }] }).sort({ appliedAt: 1, _id: 1 }).toArray()
    const applicantHistories = await historiesFor(db, candidates.map((application) => application.customerId))
    const scoredCandidates = []
    for (const application of candidates) {
      const history = applicantHistories.get(String(application.customerId)) || { completed: 0, noShows: 0 }
      const scored = scoreApplication(application, job, history)
      await applications.updateOne(
        pendingApplicationFilter(application),
        { $set: { score: scored.score, scoreBreakdown: scored.scoreBreakdown, eligibleForAutomaticShortlisting: scored.eligible, decisionReason: scored.decisionReason || null, automationVersion: AUTOMATION_VERSION, scoredAt: now } }
      )
      scoredCandidates.push({ ...application, ...scored })
    }

    if (!hasDeadline && !closedOrFilled) {
      const eligibleCount = scoredCandidates.filter((application) => application.eligible).length
      const createdAt = new Date(job.createdAt || now)
      const waitedSevenDays = now.getTime() - createdAt.getTime() >= 7 * 24 * 60 * 60 * 1000
      if (eligibleCount < Number(job.workersRequired || 0) && !waitedSevenDays) return { finalized: false, reason: 'waiting-for-eligible-applicants' }
    }

    const [legacySelected, existingAutomaticShortlisted, existingReserves] = await Promise.all([
      applications.countDocuments({ jobId: id, status: { $in: ['SELECTED', 'ACCEPTED'] }, automationVersion: { $ne: AUTOMATION_VERSION } }),
      applications.countDocuments({ jobId: id, status: 'SHORTLISTED', automationVersion: AUTOMATION_VERSION }),
      applications.countDocuments({ jobId: id, status: 'WAITLISTED', automationVersion: AUTOMATION_VERSION }),
    ])
    const alreadySelected = legacySelected + existingAutomaticShortlisted
    const positions = Math.max(0, Number(job.workersRequired || 0) - alreadySelected)
    const eligible = rankApplications(scoredCandidates.filter((application) => application.eligible && application.score >= MINIMUM_SCORE))
    const reserveLimit = positions > 0 ? Math.max(0, reserveCountFor(job.workersRequired) - existingReserves) : 0
    const shortlist = closedOrFilled ? [] : eligible.slice(0, positions)
    const reserves = closedOrFilled ? [] : eligible.slice(positions, positions + reserveLimit)
    const shortlistIds = new Set(shortlist.map((application) => String(application._id)))
    const reserveIds = new Map(reserves.map((application, index) => [String(application._id), index + 1]))
    let shortlisted = 0
    let waitlisted = 0
    let rejected = 0

    for (const application of candidates) {
      const key = String(application._id)
      const status = shortlistIds.has(key) ? 'SHORTLISTED' : reserveIds.has(key) ? 'WAITLISTED' : 'REJECTED'
      const decisionReason = status === 'REJECTED'
        ? (application.decisionReason || (closedOrFilled ? 'Job already filled or closed' : application.score < MINIMUM_SCORE ? 'Did not meet the minimum score' : 'Position filled'))
        : ''
      const updated = await markApplication(db, application, status, job, {
        waitlistPosition: reserveIds.get(key),
        decisionReason,
        note: status === 'SHORTLISTED' ? `Automatic score ${scoredCandidates.find((row) => String(row._id) === key)?.score ?? 0}` : status === 'WAITLISTED' ? 'Reserve list position assigned automatically' : decisionReason,
      })
      if (!updated) continue
      await upsertDecisionNotification(db, updated, job, now)
      if (status === 'SHORTLISTED') shortlisted++
      else if (status === 'WAITLISTED') waitlisted++
      else rejected++
    }

    await db.collection('casual_jobs').updateOne(
      { _id: id, autoShortlistingLockUntil: lockUntil },
      { $set: { status: 'CLOSED', selectedWorkers: closedOrFilled ? alreadySelected : alreadySelected + shortlisted, isFilled: closedOrFilled ? job.isFilled === true : alreadySelected + shortlisted >= Number(job.workersRequired || 0), autoShortlistingComplete: true, autoShortlistingCompletedAt: now, decisionsRunAt: now, updatedAt: now }, $unset: { autoShortlistingLockUntil: '' } }
    )
    invalidateDashboardCache()
    return { finalized: true, shortlisted, waitlisted, rejected, positions }
  } finally {
    await db.collection('casual_jobs').updateOne({ _id: id, autoShortlistingLockUntil: lockUntil, autoShortlistingComplete: { $ne: true } }, { $unset: { autoShortlistingLockUntil: '' } }).catch(() => {})
  }
}

async function promoteNextReserve(jobId, reason) {
  const id = toObjectId(jobId)
  if (!id) return null
  const db = getDatabase()
  const job = await db.collection('casual_jobs').findOne({ _id: id })
  if (!job) return null
  const now = new Date()
  const slot = await db.collection('casual_jobs').findOneAndUpdate(
    { _id: id, $expr: { $lt: [{ $ifNull: ['$selectedWorkers', 0] }, '$workersRequired'] } },
    [{ $set: { selectedWorkers: { $add: [{ $ifNull: ['$selectedWorkers', 0] }, 1] }, isFilled: { $gte: [{ $add: [{ $ifNull: ['$selectedWorkers', 0] }, 1] }, '$workersRequired'] }, updatedAt: now } }],
    { returnDocument: 'after', includeResultMetadata: false }
  )
  if (!slot) return null
  const reserve = await db.collection('job_applications').findOneAndUpdate(
    { jobId: id, automationVersion: AUTOMATION_VERSION, status: 'WAITLISTED' },
    {
      $set: {
        status: 'SHORTLISTED',
        confirmationStatus: 'PENDING',
        confirmationDueAt: new Date(now.getTime() + CONFIRMATION_HOURS * 60 * 60 * 1000),
        shortlistedAt: now,
        waitlistPosition: null,
        updatedAt: now,
      },
      $push: { statusHistory: { status: 'SHORTLISTED', changedAt: now, changedBy: 'system', note: `Promoted from reserve list: ${reason}` } },
    },
    { sort: { waitlistPosition: 1, score: -1, appliedAt: 1 }, returnDocument: 'after', includeResultMetadata: false }
  )
  const application = reserve && (reserve.value || reserve)
  if (!application) {
    await db.collection('casual_jobs').updateOne({ _id: id, selectedWorkers: { $gt: 0 } }, { $inc: { selectedWorkers: -1 }, $set: { isFilled: false, updatedAt: now } })
    return null
  }
  await upsertDecisionNotification(db, application, job, now)
  invalidateDashboardCache()
  return withIds([application])[0]
}

async function handleConfirmation(applicationId, customerId, decision) {
  const id = toObjectId(applicationId)
  const ownerId = toObjectId(customerId)
  if (!id) throw Object.assign(new Error('Invalid application id'), { statusCode: 400 })
  if (!ownerId) throw Object.assign(new Error('Invalid customer id'), { statusCode: 401 })
  if (!['CONFIRM', 'DECLINE'].includes(decision)) throw Object.assign(new Error('Decision must be CONFIRM or DECLINE'), { statusCode: 400 })
  const db = getDatabase()
  const now = new Date()
  const application = await db.collection('job_applications').findOne({ _id: id, customerId: ownerId, automationVersion: AUTOMATION_VERSION, status: 'SHORTLISTED' })
  if (!application) throw Object.assign(new Error('Shortlisted application not found'), { statusCode: 404 })
  if (application.confirmationStatus === 'CONFIRMED') return withIds([application])[0]
  if (application.confirmationDueAt && new Date(application.confirmationDueAt) <= now) throw Object.assign(new Error('The confirmation window has expired'), { statusCode: 409 })

  const status = decision === 'CONFIRM' ? 'CONFIRMED' : 'DECLINED'
  const update = await db.collection('job_applications').updateOne(
    { _id: id, customerId: ownerId, status: 'SHORTLISTED', confirmationStatus: 'PENDING' },
    {
      $set: { confirmationStatus: status, ...(decision === 'DECLINE' ? { status: 'WITHDRAWN' } : { confirmedAt: now }), updatedAt: now },
      $push: { statusHistory: { status: decision === 'DECLINE' ? 'WITHDRAWN' : 'SHORTLISTED', changedAt: now, changedBy: `customer:${ownerId}`, note: decision === 'DECLINE' ? 'Worker declined reporting assignment' : 'Worker confirmed reporting assignment' } },
    }
  )
  if (!update.matchedCount) throw Object.assign(new Error('Application changed; reload and retry'), { statusCode: 409 })
  if (decision === 'DECLINE') {
    await releaseJobPosition(db, application.jobId)
    await promoteNextReserve(application.jobId, 'the shortlisted worker declined')
  }
  invalidateDashboardCache()
  return withIds([await db.collection('job_applications').findOne({ _id: id })])[0]
}

async function removeShortlistedWorker(applicationId, adminId, reason) {
  const id = toObjectId(applicationId)
  const actorId = toObjectId(adminId)
  const note = String(reason || '').trim().slice(0, 500)
  if (!id) throw Object.assign(new Error('Invalid application id'), { statusCode: 400 })
  if (note.length < 5) throw Object.assign(new Error('A written reason of at least 5 characters is required'), { statusCode: 400 })
  const db = getDatabase()
  const application = await db.collection('job_applications').findOne({ _id: id, automationVersion: AUTOMATION_VERSION, status: 'SHORTLISTED' })
  if (!application) throw Object.assign(new Error('Shortlisted application not found'), { statusCode: 404 })
  const now = new Date()
  const result = await db.collection('job_applications').updateOne(
    { _id: id, status: 'SHORTLISTED', automationVersion: AUTOMATION_VERSION },
    { $set: { status: 'WITHDRAWN', confirmationStatus: 'DECLINED', exceptionReason: note, reviewedBy: actorId, reviewedAt: now, updatedAt: now }, $push: { statusHistory: { status: 'WITHDRAWN', changedAt: now, changedBy: `admin:${actorId}`, note } } }
  )
  if (!result.matchedCount) throw Object.assign(new Error('Application changed; refresh and retry'), { statusCode: 409 })
  await releaseJobPosition(db, application.jobId)
  const replacement = await promoteNextReserve(application.jobId, 'an administrator removed a worker with a documented reason')
  invalidateDashboardCache()
  return { removed: true, replacement }
}

async function markAttendance(applicationId, adminId, attendanceStatus, note) {
  const id = toObjectId(applicationId)
  const actorId = toObjectId(adminId)
  const normalized = String(attendanceStatus || '').toUpperCase()
  const reason = String(note || '').trim().slice(0, 500)
  if (!id) throw Object.assign(new Error('Invalid application id'), { statusCode: 400 })
  if (!['PRESENT', 'NO_SHOW', 'EXCUSED'].includes(normalized)) throw Object.assign(new Error('Attendance must be PRESENT, NO_SHOW, or EXCUSED'), { statusCode: 400 })
  if (normalized !== 'PRESENT' && reason.length < 5) throw Object.assign(new Error('A written reason is required for a no-show or excused attendance record'), { statusCode: 400 })
  const result = await getDatabase().collection('job_applications').updateOne(
    { _id: id, automationVersion: AUTOMATION_VERSION, status: 'SHORTLISTED', confirmationStatus: 'CONFIRMED' },
    { $set: { attendanceStatus: normalized, attendanceNote: reason, attendanceMarkedAt: new Date(), attendanceMarkedBy: actorId, updatedAt: new Date() } }
  )
  if (!result.matchedCount) throw Object.assign(new Error('A confirmed shortlisted worker was not found'), { statusCode: 404 })
  return { attendanceStatus: normalized }
}

async function releaseJobPosition(db, jobId) {
  await db.collection('casual_jobs').updateOne(
    { _id: jobId, selectedWorkers: { $gt: 0 } },
    { $inc: { selectedWorkers: -1 }, $set: { isFilled: false, updatedAt: new Date() } }
  )
}

async function runAutomaticShortlisting() {
  const db = getDatabase()
  const now = new Date()
  const dueJobs = await db.collection('casual_jobs').find({
    autoShortlistingComplete: { $ne: true },
    $or: [
      { status: 'OPEN', deadline: { $lte: now.toISOString().slice(0, 10) } },
      { status: 'OPEN', $or: [{ deadline: { $exists: false } }, { deadline: null }, { deadline: '' }] },
      { status: 'CLOSED' },
      { isFilled: true },
    ],
  }, { projection: { _id: 1 } }).limit(100).toArray()
  const finalized = []
  for (const job of dueJobs) finalized.push({ jobId: String(job._id), ...(await finalizeJob(job._id)) })

  const expired = await db.collection('job_applications').find({ automationVersion: AUTOMATION_VERSION, status: 'SHORTLISTED', confirmationStatus: 'PENDING', confirmationDueAt: { $lte: now } }, { projection: { _id: 1, jobId: 1, customerId: 1 } }).limit(100).toArray()
  let promoted = 0
  for (const application of expired) {
    const result = await db.collection('job_applications').updateOne(
      { _id: application._id, status: 'SHORTLISTED', confirmationStatus: 'PENDING', confirmationDueAt: { $lte: now } },
      { $set: { status: 'WITHDRAWN', confirmationStatus: 'TIMED_OUT', updatedAt: now }, $push: { statusHistory: { status: 'WITHDRAWN', changedAt: now, changedBy: 'system', note: 'Reporting confirmation expired after 24 hours' } } }
    )
    if (result.matchedCount) {
      await releaseJobPosition(db, application.jobId)
      const replacement = await promoteNextReserve(application.jobId, 'the confirmation window expired')
      if (replacement) promoted++
    }
  }
  return { jobsProcessed: dueJobs.length, finalized, expiredConfirmations: expired.length, promotedReserves: promoted }
}

module.exports = {
  AUTOMATION_VERSION,
  CONFIRMATION_HOURS,
  finalizeJob,
  handleConfirmation,
  markAttendance,
  promoteNextReserve,
  removeShortlistedWorker,
  runAutomaticShortlisting,
  scoreNewApplication,
}
