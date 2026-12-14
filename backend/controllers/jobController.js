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
      projection: { title: 1, description: 1, activity: 1, workersRequired: 1, selectedWorkers: 1, dailyWage: 1, deadline: 1, startDate: 1, endDate: 1, reportingTime: 1, reportingInstructions: 1, requiredSkills: 1, status: 1, isFilled: 1, location: 1, contact: 1, createdAt: 1 },
    }).sort({ startDate: 1, createdAt: -1 })
    cursor = cursor.skip(pagination.skip).limit(pagination.limit)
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
      { $lookup: { from: 'job_applications', let: { jobId: '$_id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$jobId', '$$jobId'] }, { $eq: ['$automationVersion', require('../utils/automaticShortlisting').AUTOMATION_VERSION] }, { $eq: ['$status', 'SHORTLISTED'] }] } } }, { $count: 'count' }], as: 'shortlistedCount' } },
      { $set: {
        applicants: { $ifNull: [{ $arrayElemAt: ['$applicationCount.count', 0] }, 0] },
        shortlistedWorkers: { $ifNull: [{ $arrayElemAt: ['$shortlistedCount.count', 0] }, 0] },
      } },
      { $project: { applicationCount: 0, shortlistedCount: 0 } },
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
    const { title, description, activity, workersRequired, dailyWage, deadline, startDate, endDate, reportingTime, reportingInstructions, requiredSkills = [], status = 'DRAFT', location, contact } = req.body
    if (!title || !description || !activity || !Number.isInteger(Number(workersRequired)) || Number(workersRequired) <= 0 || !Number.isFinite(Number(dailyWage)) || Number(dailyWage) <= 0 || !['DRAFT', 'OPEN', 'CLOSED'].includes(status)) return res.status(400).json({ message: 'Invalid job details' })
    if (deadline) {
      const parsedDeadline = new Date(`${deadline}T00:00:00.000Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(parsedDeadline.getTime()) || parsedDeadline.toISOString().slice(0, 10) !== deadline) return res.status(400).json({ message: 'Application deadline must be a valid date' })
    }
    if (!Array.isArray(requiredSkills) || requiredSkills.some((skill) => typeof skill !== 'string' || !skill.trim())) return res.status(400).json({ message: 'Required skills must be a list of non-empty strings' })
    const result = await getDatabase().collection('casual_jobs').insertOne({ title: String(title).trim(), description: String(description).trim(), activity: String(activity).trim(), workersRequired: Number(workersRequired), selectedWorkers: 0, isFilled: false, autoShortlistingComplete: false, dailyWage: Number(dailyWage), deadline: deadline || null, startDate, endDate: endDate || startDate, reportingTime: String(reportingTime || ''), reportingInstructions: String(reportingInstructions || ''), requiredSkills: [...new Set(requiredSkills.map((skill) => skill.trim()).filter(Boolean))].slice(0, 30), location: String(location || '').trim(), contact: String(contact || '').trim(), status, createdBy: toObjectId(req.user.userId), createdAt: new Date(), updatedAt: new Date() })
    invalidateDashboardCache()
    res.status(201).json({ id: result.insertedId.toString(), message: 'Job created' })
  } catch (error) { next(error) }
}
async function update(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid job id' })
    const { title, description, activity, workersRequired, dailyWage, deadline, startDate, endDate, reportingTime, reportingInstructions, requiredSkills, status, location, contact } = req.body
    const changes = Object.fromEntries(Object.entries({
      title: title === undefined ? undefined : String(title).trim(),
      description: description === undefined ? undefined : String(description).trim(),
      activity: activity === undefined ? undefined : String(activity).trim(),
      workersRequired: workersRequired === undefined ? undefined : Number(workersRequired),
      dailyWage: dailyWage === undefined ? undefined : Number(dailyWage),
      deadline, startDate, endDate, reportingTime, reportingInstructions, status,
      location: location === undefined ? undefined : String(location).trim(),
      contact: contact === undefined ? undefined : String(contact).trim(),
    }).filter(([, value]) => value !== undefined))
    if (changes.deadline === '') changes.deadline = null
    if (changes.deadline) {
      const parsedDeadline = new Date(`${changes.deadline}T00:00:00.000Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(changes.deadline) || Number.isNaN(parsedDeadline.getTime()) || parsedDeadline.toISOString().slice(0, 10) !== changes.deadline) return res.status(400).json({ message: 'Application deadline must be a valid date' })
    }
    if (requiredSkills !== undefined) {
      if (!Array.isArray(requiredSkills) || requiredSkills.some((skill) => typeof skill !== 'string' || !skill.trim())) return res.status(400).json({ message: 'Required skills must be a list of non-empty strings' })
      changes.requiredSkills = [...new Set(requiredSkills.map((skill) => skill.trim()).filter(Boolean))].slice(0, 30)
    }
    if (changes.workersRequired !== undefined && (!Number.isInteger(changes.workersRequired) || changes.workersRequired <= 0)) return res.status(400).json({ message: 'Workers required must be a positive whole number' })
    if (changes.status !== undefined && !['DRAFT', 'OPEN', 'CLOSED'].includes(changes.status)) return res.status(400).json({ message: 'Invalid job status' })
    changes.updatedAt = new Date()
    const result = await getDatabase().collection('casual_jobs').updateOne({ _id: id }, { $set: changes })
    if (!result.matchedCount) return res.status(404).json({ message: 'Job not found' })
    invalidateDashboardCache()
    res.json({ message: 'Job updated' })
  } catch (error) { next(error) }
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
