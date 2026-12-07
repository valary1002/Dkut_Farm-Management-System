const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery, escapedRegex } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

async function list(req, res, next) {
  try {
    const db = getDatabase()
    const filter = { status: 'OPEN', isFilled: { $ne: true } }
    const search = String(req.query.search || '').trim()
    if (search) {
      const regex = new RegExp(escapedRegex(search), 'i')
      filter.$or = [{ title: regex }, { description: regex }, { activity: regex }, { location: regex }]
    }
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    let cursor = db.collection('casual_jobs').find(filter, {
      projection: { title: 1, description: 1, activity: 1, workersRequired: 1, selectedWorkers: 1, dailyWage: 1, deadline: 1, startDate: 1, status: 1, isFilled: 1, location: 1, contact: 1, createdAt: 1 },
    }).sort({ startDate: 1, createdAt: -1 })
    if (hasPagination) {
      cursor = cursor.skip(pagination.skip).limit(pagination.limit)
    }
    const [rows, total] = await Promise.all([
      cursor.toArray(),
      hasPagination ? db.collection('casual_jobs').countDocuments(filter) : Promise.resolve(null),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    res.set('Cache-Control', 'private, max-age=30')
    res.set('Vary', 'Authorization')
    res.json(withIds(rows))
  } catch (error) { next(error) }
}
async function listAll(req, res, next) {
  try {
    const db = getDatabase()
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const pipeline = [
      { $sort: { createdAt: -1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $lookup: { from: 'job_applications', let: { jobId: '$_id' }, pipeline: [{ $match: { $expr: { $eq: ['$jobId', '$$jobId'] } } }, { $count: 'count' }], as: 'applicationCount' } },
      { $set: { applicants: { $ifNull: [{ $arrayElemAt: ['$applicationCount.count', 0] }, 0] } } },
      { $project: { applicationCount: 0 } },
    ]
    const [rows, total] = await Promise.all([
      db.collection('casual_jobs').aggregate(pipeline).toArray(),
      hasPagination ? db.collection('casual_jobs').countDocuments() : Promise.resolve(0),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    const jobs = withIds(rows)
    res.json(hasPagination ? { items: jobs, total } : jobs)
  } catch (error) { next(error) }
}
async function create(req, res, next) {
  try {
    const { title, description, activity, workersRequired, dailyWage, deadline, startDate, status = 'DRAFT', location, contact } = req.body
    if (!title || !description || !activity || !Number.isFinite(Number(workersRequired)) || Number(workersRequired) <= 0 || !Number.isFinite(Number(dailyWage)) || Number(dailyWage) <= 0 || !['DRAFT', 'OPEN', 'CLOSED'].includes(status)) return res.status(400).json({ message: 'Invalid job details' })
    const result = await getDatabase().collection('casual_jobs').insertOne({ title, description, activity, workersRequired: Number(workersRequired), selectedWorkers: 0, isFilled: false, dailyWage: Number(dailyWage), deadline, startDate, location, contact, status, createdBy: toObjectId(req.user.userId), createdAt: new Date(), updatedAt: new Date() })
    invalidateDashboardCache()
    res.status(201).json({ id: result.insertedId.toString(), message: 'Job created' })
  } catch (error) { next(error) }
}
async function update(req, res, next) {
  try { const { title, description, activity, workersRequired, dailyWage, deadline, startDate, status, location, contact } = req.body; const changes = Object.fromEntries(Object.entries({ title, description, activity, workersRequired: workersRequired === undefined ? undefined : Number(workersRequired), dailyWage: dailyWage === undefined ? undefined : Number(dailyWage), deadline, startDate, status, location, contact }).filter(([, value]) => value !== undefined)); changes.updatedAt = new Date(); await getDatabase().collection('casual_jobs').updateOne({ _id: toObjectId(req.params.id) }, { $set: changes }); invalidateDashboardCache(); res.json({ message: 'Job updated' }) } catch (error) { next(error) }
}
async function remove(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid job id' })
    const referenced = await getDatabase().collection('job_applications').findOne({ jobId: id }, { projection: { _id: 1 } })
    if (referenced) return res.status(409).json({ message: 'Job cannot be deleted because it has applications' })
    const result = await getDatabase().collection('casual_jobs').deleteOne({ _id: id })
    if (result.deletedCount !== 1) return res.status(404).json({ message: 'Job not found' })
    invalidateDashboardCache()
    res.status(204).send()
  } catch (error) { next(error) }
}
module.exports = { list, listAll, create, update, remove }
