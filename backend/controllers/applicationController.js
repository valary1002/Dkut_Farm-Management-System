const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')
const { AUTOMATION_VERSION, handleConfirmation, markAttendance, removeShortlistedWorker, scoreNewApplication } = require('../utils/automaticShortlistingService')

async function apply(req, res, next) {
  try {
    const { fullName, email, phone, address, applicationMessage } = req.body
    const skills = Array.isArray(req.body.skills) ? req.body.skills : String(req.body.skills || '').split(',')
    const normalizedSkills = [...new Set(skills.map((skill) => String(skill || '').trim()).filter(Boolean).map((skill) => skill.slice(0, 60)))].slice(0, 30)
    const experienceYears = req.body.experienceYears === undefined || req.body.experienceYears === '' ? 0 : Number(req.body.experienceYears)
    const availabilityStart = String(req.body.availabilityStart || '').trim()
    const availabilityEnd = String(req.body.availabilityEnd || '').trim()
    const datePattern = /^\d{4}-\d{2}-\d{2}$/
    if (!Number.isFinite(experienceYears) || experienceYears < 0 || experienceYears > 60) {
      return res.status(400).json({ message: 'Experience years must be between 0 and 60' })
    }
    const jobId = toObjectId(req.params.jobId)
    const job = jobId && await getDatabase().collection('casual_jobs').findOne({ _id: jobId })
    if (!job) return res.status(404).json({ message: 'Job not found' })
    if (Boolean(availabilityStart) !== Boolean(availabilityEnd) || (availabilityStart && (!datePattern.test(availabilityStart) || !datePattern.test(availabilityEnd) || availabilityEnd < availabilityStart))) {
      return res.status(400).json({ message: 'Provide a valid availability date range or leave it blank' })
    }
    let availabilityDates = Array.isArray(req.body.availabilityDates) ? req.body.availabilityDates.map((date) => String(date).trim()) : []
    if (!availabilityDates.length && availabilityStart && availabilityEnd) {
      const start = new Date(`${availabilityStart}T00:00:00.000Z`)
      const end = new Date(`${availabilityEnd}T00:00:00.000Z`)
      const numberOfDays = Math.floor((end - start) / 86400000) + 1
      if (numberOfDays > 366) return res.status(400).json({ message: 'Availability cannot exceed 366 days' })
      availabilityDates = Array.from({ length: numberOfDays }, (_, index) => new Date(start.getTime() + index * 86400000).toISOString().slice(0, 10))
    }
    if (availabilityDates.length > 366 || availabilityDates.some((date) => !datePattern.test(date) || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date)) {
      return res.status(400).json({ message: 'Availability dates must be valid calendar dates (up to 366)' })
    }
    const now = new Date()
    const result = await getDatabase().collection('job_applications').insertOne({
      jobId,
      customerId: toObjectId(req.user.userId),
      fullName,
      email,
      phone,
      address,
      applicationMessage,
      skills: normalizedSkills,
      experienceYears,
      availabilityDates: [...new Set(availabilityDates)].sort(),
      availabilityStart,
      availabilityEnd,
      automationVersion: AUTOMATION_VERSION,
      eligibleForAutomaticShortlisting: false,
      status: 'PENDING',
      statusHistory: [{ status: 'PENDING', changedAt: now, changedBy: `customer:${req.user.userId}`, note: 'Application submitted; automatic decision queued' }],
      appliedAt: now,
    })
    let decision
    try { decision = await scoreNewApplication(result.insertedId) } catch (scoreError) { console.error('Automatic application scoring deferred:', scoreError?.name || 'Error') }
    invalidateDashboardCache()
    res.status(201).json({ id: result.insertedId.toString(), status: decision?.status || 'PENDING', message: 'Application submitted' })
  } catch (error) {
    if (error.code === 11000) {
      const jobId = toObjectId(req.params.jobId)
      const customerId = toObjectId(req.user.userId)
      if (jobId && customerId) await getDatabase().collection('job_applications').updateOne(
        { jobId, customerId },
        { $push: { duplicateAttemptReasons: { $each: [{ at: new Date(), status: 'REJECTED', changedBy: 'system', reason: 'Duplicate application to this job' }], $slice: -10 } } }
      ).catch(() => {})
      return res.status(409).json({ message: 'Duplicate application to this job' })
    }
    next(error)
  }
}
async function mine(req, res, next) {
  try {
    const db = getDatabase()
    const filter = { customerId: toObjectId(req.user.userId) }
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 25)
    const pipeline = [
      { $match: filter },
      { $sort: { appliedAt: -1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $lookup: { from: 'casual_jobs', localField: 'jobId', foreignField: '_id', as: 'job' } },
      { $set: {
        jobTitle: { $arrayElemAt: ['$job.title', 0] },
        jobStartDate: { $arrayElemAt: ['$job.startDate', 0] },
        jobReportingTime: { $arrayElemAt: ['$job.reportingTime', 0] },
        jobLocation: { $arrayElemAt: ['$job.location', 0] },
        jobReportingInstructions: { $arrayElemAt: ['$job.reportingInstructions', 0] },
      } },
      { $project: { job: 0 } },
    ]
    const [rows, total] = await Promise.all([
      db.collection('job_applications').aggregate(pipeline).toArray(),
      hasPagination ? db.collection('job_applications').countDocuments(filter) : Promise.resolve(0),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    const applications = withIds(rows)
    res.json(hasPagination ? { items: applications, total } : applications)
  } catch (error) { next(error) }
}

async function all(req, res, next) {
  try {
    const db = getDatabase()
    const filter = {}
    const jobId = req.query.jobId && req.query.jobId !== 'ALL' ? toObjectId(req.query.jobId) : null
    if (req.query.jobId && req.query.jobId !== 'ALL' && !jobId) return res.status(400).json({ message: 'Invalid job id' })
    if (jobId) filter.jobId = jobId
    const status = String(req.query.status || '').toUpperCase()
    if (status && status !== 'ALL') filter.status = status
    const search = String(req.query.search || '').trim()
    const { escapedRegex } = require('../utils/query')
    const regex = search ? new RegExp(escapedRegex(search), 'i') : null
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const matchingPipeline = [
      { $match: filter },
      { $lookup: { from: 'casual_jobs', localField: 'jobId', foreignField: '_id', as: 'job' } },
      { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customer' } },
      { $set: {
        jobTitle: { $arrayElemAt: ['$job.title', 0] },
        jobStartDate: { $arrayElemAt: ['$job.startDate', 0] },
        jobReportingTime: { $arrayElemAt: ['$job.reportingTime', 0] },
        jobReportingInstructions: { $arrayElemAt: ['$job.reportingInstructions', 0] },
        jobRequiredSkills: { $arrayElemAt: ['$job.requiredSkills', 0] },
        jobWorkersRequired: { $arrayElemAt: ['$job.workersRequired', 0] },
        jobLocation: { $arrayElemAt: ['$job.location', 0] },
        jobContact: { $arrayElemAt: ['$job.contact', 0] },
        applicantName: { $ifNull: ['$fullName', { $arrayElemAt: ['$customer.fullName', 0] }] },
        email: { $ifNull: ['$email', { $arrayElemAt: ['$customer.email', 0] }] },
        phone: { $ifNull: ['$phone', { $arrayElemAt: ['$customer.phone', 0] }] },
      } },
      ...(regex ? [{ $match: { $or: [{ jobTitle: regex }, { applicantName: regex }, { phone: regex }, { applicationMessage: regex }] } }] : []),
      { $project: { job: 0, customer: 0 } },
    ]
    const [rows, countRows] = await Promise.all([
      db.collection('job_applications').aggregate([
        ...matchingPipeline,
        { $sort: status === 'SHORTLISTED' ? { score: -1, appliedAt: 1, _id: 1 } : { appliedAt: -1 } },
        { $skip: pagination.skip },
        { $limit: pagination.limit },
      ]).toArray(),
      hasPagination ? db.collection('job_applications').aggregate([...matchingPipeline, { $count: 'total' }]).toArray() : Promise.resolve([]),
    ])
    const total = countRows[0]?.total || 0
    if (hasPagination) res.set('X-Total-Count', String(total))
    const applications = withIds(rows).map((application) => ({ ...application, statusHistory: application.statusHistory || [] }))
    res.json(hasPagination ? { items: applications, total } : applications)
  } catch (error) { next(error) }
}

async function shortlisted(req, res, next) {
  try {
    req.query.status = 'SHORTLISTED'
    return all(req, res, next)
  } catch (error) { next(error) }
}

async function decisionSummary(req, res, next) {
  try {
    const jobId = toObjectId(req.query.jobId)
    if (!jobId) return res.status(400).json({ message: 'A valid job id is required' })
    const db = getDatabase()
    const job = await db.collection('casual_jobs').findOne({ _id: jobId })
    if (!job) return res.status(404).json({ message: 'Job not found' })
    const rows = await db.collection('job_applications').aggregate([
      { $match: { jobId } },
      { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customer' } },
      { $set: {
        applicantName: { $ifNull: ['$fullName', { $arrayElemAt: ['$customer.fullName', 0] }] },
        phone: { $ifNull: ['$phone', { $arrayElemAt: ['$customer.phone', 0] }] },
      } },
      { $project: { customer: 0, email: 0, address: 0, applicationMessage: 0 } },
      { $sort: { score: -1, appliedAt: 1, _id: 1 } },
    ]).toArray()
    const applications = withIds(rows)
    const shortlisted = applications.filter((application) => ['SHORTLISTED', 'SELECTED', 'ACCEPTED'].includes(String(application.status).toUpperCase()))
    const waitlisted = applications.filter((application) => application.status === 'WAITLISTED')
    const rejected = applications.filter((application) => ['REJECTED', 'NOT_SHORTLISTED'].includes(application.status))
    res.json({
      job: withIds([job])[0],
      shortlisted,
      waitlisted,
      rejected,
      rejectedCount: rejected.length,
      pendingCount: applications.filter((application) => application.status === 'PENDING').length,
      positionsFilled: Math.min(Number(job.workersRequired || 0), shortlisted.length),
      positionsRequired: Number(job.workersRequired || 0),
    })
  } catch (error) { next(error) }
}

async function confirmAutomaticShortlist(req, res, next) {
  try {
    const decision = String(req.body.decision || '').toUpperCase()
    const application = await handleConfirmation(req.params.id, req.user.userId, decision)
    res.json({ message: decision === 'CONFIRM' ? 'Reporting attendance confirmed' : 'You declined this reporting assignment', application })
  } catch (error) { next(error) }
}

async function removeAutomaticShortlist(req, res, next) {
  try {
    const result = await removeShortlistedWorker(req.params.id, req.user.userId, req.body.reason)
    res.json({ message: 'Worker removed and reserve promotion processed', ...result })
  } catch (error) { next(error) }
}

async function recordAutomaticAttendance(req, res, next) {
  try {
    const result = await markAttendance(req.params.id, req.user.userId, req.body.status, req.body.note)
    res.json({ message: 'Attendance recorded', ...result })
  } catch (error) { next(error) }
}

module.exports = { apply, mine, all, shortlisted, decisionSummary, confirmAutomaticShortlist, removeAutomaticShortlist, recordAutomaticAttendance }
