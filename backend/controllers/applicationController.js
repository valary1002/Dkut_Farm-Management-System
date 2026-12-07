const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

async function apply(req, res, next) {
  try {
    const { fullName, email, phone, address, applicationMessage } = req.body
    const jobId = toObjectId(req.params.jobId)
    const job = jobId && await getDatabase().collection('casual_jobs').findOne({ _id: jobId, status: 'OPEN', isFilled: { $ne: true } })
    if (!job) return res.status(400).json({ message: 'Job is not open or does not exist' })
    const now = new Date()
    const result = await getDatabase().collection('job_applications').insertOne({ jobId, customerId: toObjectId(req.user.userId), fullName, email, phone, address, applicationMessage, status: 'PENDING', statusHistory: [{ status: 'PENDING', changedAt: now, changedBy: `customer:${req.user.userId}`, note: 'Application submitted' }], appliedAt: now })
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
      ...(hasPagination ? [{ $skip: pagination.skip }, { $limit: pagination.limit }] : []),
      { $lookup: { from: 'casual_jobs', localField: 'jobId', foreignField: '_id', as: 'job' } },
      { $set: { jobTitle: { $arrayElemAt: ['$job.title', 0] } } },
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
        { $sort: { appliedAt: -1 } },
        ...(hasPagination ? [{ $skip: pagination.skip }, { $limit: pagination.limit }] : []),
      ]).toArray(),
      hasPagination ? db.collection('job_applications').aggregate([...matchingPipeline, { $count: 'total' }]).toArray() : Promise.resolve([]),
    ])
    const total = countRows[0]?.total || 0
    if (hasPagination) res.set('X-Total-Count', String(total))
    const applications = withIds(rows).map((application) => ({ ...application, statusHistory: application.statusHistory || [] }))
    res.json(hasPagination ? { items: applications, total } : applications)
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

async function decide(req, res, next) {
  const db = getDatabase()
  const session = require('../config/database').getClient().startSession()
  try {
    const applicationId = toObjectId(req.params.id)
    if (!applicationId) return res.status(400).json({ message: 'Invalid application id' })
    const decision = String(req.body.decision || '').toUpperCase()
    const note = String(req.body.note || '').trim().slice(0, 500)
    if (!['SELECTED', 'REJECTED'].includes(decision)) return res.status(400).json({ message: 'Decision must be SELECTED or REJECTED' })
    let response
    const useTransactions = process.env.MONGODB_TRANSACTIONS === 'true'
    const execute = async (activeSession) => {
      const options = activeSession ? { session: activeSession } : {}
      const applications = db.collection('job_applications')
      const application = await applications.findOne({ _id: applicationId }, options)
      if (!application) throw Object.assign(new Error('Application not found'), { statusCode: 404 })
      const current = String(application.status || 'PENDING').toUpperCase()
      if (current === decision) {
        if (decision === 'SELECTED') {
          const job = await db.collection('casual_jobs').findOne({ _id: application.jobId }, options)
          if (!job) throw Object.assign(new Error('Job not found'), { statusCode: 404 })
          await db.collection('notifications').updateOne(
            { userId: application.customerId, type: 'application_selected', relatedApplicationId: application._id },
            { $setOnInsert: { ...selectionNotification(application, job), createdAt: new Date() } },
            { ...options, upsert: true }
          )
        } else {
          await db.collection('notifications').deleteOne({ userId: application.customerId, type: 'application_selected', relatedApplicationId: application._id }, options)
        }
        response = { message: `Application is already ${decision.toLowerCase()}`, application: withIds([application])[0] }
        return
      }
      const allowed = (['PENDING', 'SHORTLISTED', 'ACCEPTED'].includes(current) && ['SELECTED', 'REJECTED'].includes(decision)) ||
        (current === 'REJECTED' && decision === 'SELECTED') ||
        (current === 'SELECTED' && decision === 'REJECTED')
      if (!allowed) throw Object.assign(new Error(`Cannot change an application from ${current} to ${decision}`), { statusCode: 409 })
      if (current === 'SELECTED' && decision === 'REJECTED' && note.length < 5) {
        throw Object.assign(new Error('A note of at least 5 characters is required to reverse a selection'), { statusCode: 400 })
      }

      const job = await db.collection('casual_jobs').findOne({ _id: application.jobId }, options)
      if (!job) throw Object.assign(new Error('Job not found'), { statusCode: 404 })
      if (decision === 'SELECTED' && current !== 'SELECTED') {
        const selectedCount = await applications.countDocuments({ jobId: job._id, status: 'SELECTED' }, options)
        await db.collection('casual_jobs').updateOne({ _id: job._id, selectedWorkers: { $exists: false } }, { $set: { selectedWorkers: selectedCount } }, options)
        const reserve = await db.collection('casual_jobs').updateOne(
          { _id: job._id, status: 'OPEN', $expr: { $lt: [{ $ifNull: ['$selectedWorkers', selectedCount] }, '$workersRequired'] } },
          { $inc: { selectedWorkers: 1 }, $set: { updatedAt: new Date() } }, options
        )
        if (!reserve.matchedCount) throw Object.assign(new Error('All open positions for this job have been filled'), { statusCode: 409 })
      }

      const now = new Date()
      const updated = await applications.findOneAndUpdate(
        { _id: applicationId, status: current },
        { $set: { status: decision, reviewNotes: note, reviewedBy: toObjectId(req.user.userId), reviewedAt: now }, $push: { statusHistory: { status: decision, changedAt: now, changedBy: `admin:${req.user.userId}`, note } } },
        { ...options, returnDocument: 'after' }
      )
      const updatedApplication = updated && (updated.value || updated)
      if (!updatedApplication || String(updatedApplication.status).toUpperCase() !== decision) {
        if (decision === 'SELECTED' && current !== 'SELECTED') await db.collection('casual_jobs').updateOne({ _id: job._id }, { $inc: { selectedWorkers: -1 } }, options)
        throw Object.assign(new Error('Application was updated by another administrator; refresh and try again'), { statusCode: 409 })
      }

      if (decision === 'SELECTED') {
        await db.collection('notifications').updateOne(
          { userId: application.customerId, type: 'application_selected', relatedApplicationId: application._id },
          { $setOnInsert: { ...selectionNotification(application, job), createdAt: now } },
          { ...options, upsert: true }
        )
      } else if (current === 'SELECTED') {
        await db.collection('casual_jobs').updateOne({ _id: job._id }, { $inc: { selectedWorkers: -1 }, $set: { updatedAt: now } }, options)
      }
      const selectedWorkers = decision === 'SELECTED' ? Number(job.selectedWorkers || 0) + 1 : Math.max(0, Number(job.selectedWorkers || 0) - (current === 'SELECTED' ? 1 : 0))
      if (selectedWorkers >= Number(job.workersRequired || Infinity)) {
        await db.collection('casual_jobs').updateOne({ _id: job._id }, { $set: { isFilled: true } }, options)
      } else if (decision === 'REJECTED' && current === 'SELECTED') {
        await db.collection('casual_jobs').updateOne({ _id: job._id }, { $set: { isFilled: false } }, options)
      }
      if (decision === 'REJECTED') {
        await db.collection('notifications').deleteOne({ userId: application.customerId, type: 'application_selected', relatedApplicationId: application._id }, options)
      }
      response = { message: `Application ${decision.toLowerCase()}`, application: withIds([updatedApplication])[0] }
    }
    if (useTransactions) await session.withTransaction(() => execute(session))
    else await execute(null)
    invalidateDashboardCache()
    res.json(response)
  } catch (error) { next(error) } finally { await session.endSession() }
}

async function review(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid application id' })
    const { status, reviewNotes = '' } = req.body
    const allowed = ['PENDING', 'SHORTLISTED', 'ACCEPTED']
    if (!allowed.includes(String(status || '').toUpperCase())) return res.status(400).json({ message: 'Use the decision endpoint for Selected or Rejected applications' })
    const normalized = String(status).toUpperCase()
    const now = new Date()
    const current = await getDatabase().collection('job_applications').findOne({ _id: id }, { projection: { status: 1 } })
    if (!current) return res.status(404).json({ message: 'Application not found' })
    const currentStatus = String(current.status || 'PENDING').toUpperCase()
    const allowedLegacyTransition = (currentStatus === 'PENDING' && normalized === 'SHORTLISTED') ||
      (currentStatus === 'SHORTLISTED' && ['ACCEPTED', 'PENDING'].includes(normalized))
    if (!allowedLegacyTransition) return res.status(409).json({ message: `Cannot change an application from ${currentStatus} to ${normalized}` })
    const updated = await getDatabase().collection('job_applications').findOneAndUpdate(
      { _id: id, status: current.status },
      { $set: { status: normalized, reviewNotes, reviewedBy: toObjectId(req.user.userId), reviewedAt: now }, $push: { statusHistory: { status: normalized, changedAt: now, changedBy: `admin:${req.user.userId}`, note: String(reviewNotes).trim().slice(0, 500) } } },
      { returnDocument: 'after' }
    )
    if (!updated || !(updated.value || updated)) return res.status(404).json({ message: 'Application not found' })
    invalidateDashboardCache()
    res.json({ message: 'Application reviewed', application: withIds([updated.value || updated])[0] })
  } catch (error) { next(error) }
}
module.exports = { apply, mine, all, review, decide }
