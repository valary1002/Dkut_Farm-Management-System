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
    const experienceYears = Number(req.body.experienceYears)
    const availabilityStart = String(req.body.availabilityStart || '').trim()
    const availabilityEnd = String(req.body.availabilityEnd || '').trim()
    const datePattern = /^\d{4}-\d{2}-\d{2}$/
    if (!normalizedSkills.length || !Number.isFinite(experienceYears) || experienceYears < 0 || experienceYears > 60 || !datePattern.test(availabilityStart) || !datePattern.test(availabilityEnd) || availabilityEnd < availabilityStart) {
      return res.status(400).json({ message: 'Provide at least one skill, valid experience years, and an availability date range' })
    }
    const jobId = toObjectId(req.params.jobId)
    const job = jobId && await getDatabase().collection('casual_jobs').findOne({ _id: jobId, status: 'OPEN', isFilled: { $ne: true } })
    if (!job) return res.status(400).json({ message: 'Job is not open or does not exist' })
    const deadline = job.deadline && new Date(`${job.deadline}T23:59:59.999Z`)
    if (!deadline || Number.isNaN(deadline.getTime()) || deadline < new Date()) return res.status(409).json({ message: 'The application deadline has passed' })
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
      availabilityStart,
      availabilityEnd,
      automationVersion: AUTOMATION_VERSION,
      eligibleForAutomaticShortlisting: false,
      status: 'PENDING',
      statusHistory: [{ status: 'PENDING', changedAt: now, changedBy: `customer:${req.user.userId}`, note: 'Application submitted; automatic scoring queued' }],
      appliedAt: now,
    })
    try { await scoreNewApplication(result.insertedId) } catch (scoreError) { console.error('Automatic application scoring deferred:', scoreError?.name || 'Error') }
    invalidateDashboardCache()
    res.status(201).json({ id: result.insertedId.toString(), message: 'Application submitted' })
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: 'You already applied for this job' }); next(error) }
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

function selectionNotification(application, job) {
  const details = [
    job.startDate ? `Reporting date: ${job.startDate}.` : '',
    job.location ? `Location: ${job.location}.` : '',
    job.contact ? `Contact: ${job.contact}.` : '',
  ].filter(Boolean).join(' ')
  return {
    userId: application.customerId,
    type: 'application_selected',
    title: `Selected for ${job.title}`,
    message: `Congratulations! You have been selected for ${job.title}. Please check the job details for reporting date and location.${details ? ` ${details}` : ''}`,
    relatedJobId: application.jobId,
    relatedApplicationId: application._id,
    read: false,
  }
}

async function decide(req, res) {
  res.status(409).json({ message: 'Shortlisting is automatic; administrators cannot select or reject workers manually' })
}

async function review(req, res) {
  res.status(409).json({ message: 'Shortlisting is automatic; this legacy review endpoint is read-only' })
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

module.exports = { apply, mine, all, shortlisted, review, decide, confirmAutomaticShortlist, removeAutomaticShortlist, recordAutomaticAttendance }
