const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

async function apply(req, res, next) {
  try {
    const { fullName, email, phone, address, applicationMessage } = req.body
    const jobId = toObjectId(req.params.jobId)
    const job = jobId && await getDatabase().collection('casual_jobs').findOne({ _id: jobId, status: 'OPEN' })
    if (!job) return res.status(400).json({ message: 'Job is not open or does not exist' })
    const result = await getDatabase().collection('job_applications').insertOne({ jobId, customerId: toObjectId(req.user.userId), fullName, email, phone, address, applicationMessage, status: 'PENDING', appliedAt: new Date() })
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
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const pipeline = [
      { $sort: { appliedAt: -1 } },
      ...(hasPagination ? [{ $skip: pagination.skip }, { $limit: pagination.limit }] : []),
      { $lookup: { from: 'casual_jobs', localField: 'jobId', foreignField: '_id', as: 'job' } },
      { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customer' } },
      { $set: {
        jobTitle: { $arrayElemAt: ['$job.title', 0] },
        applicantName: { $ifNull: ['$fullName', { $arrayElemAt: ['$customer.fullName', 0] }] },
        email: { $ifNull: ['$email', { $arrayElemAt: ['$customer.email', 0] }] },
        phone: { $ifNull: ['$phone', { $arrayElemAt: ['$customer.phone', 0] }] },
      } },
      { $project: { job: 0, customer: 0 } },
    ]
    const [rows, total] = await Promise.all([
      db.collection('job_applications').aggregate(pipeline).toArray(),
      hasPagination ? db.collection('job_applications').countDocuments() : Promise.resolve(0),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    const applications = withIds(rows)
    res.json(hasPagination ? { items: applications, total } : applications)
  } catch (error) { next(error) }
}
async function review(req, res, next) { try { const { status, reviewNotes } = req.body; if (!['SHORTLISTED', 'ACCEPTED', 'REJECTED', 'PENDING'].includes(status)) return res.status(400).json({ message: 'Invalid application status' }); await getDatabase().collection('job_applications').updateOne({ _id: toObjectId(req.params.id) }, { $set: { status, reviewNotes, reviewedBy: toObjectId(req.user.userId), reviewedAt: new Date() } }); invalidateDashboardCache(); res.json({ message: 'Application reviewed' }) } catch (error) { next(error) } }
module.exports = { apply, mine, all, review }
