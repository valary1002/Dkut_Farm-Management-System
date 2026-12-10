const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery } = require('../utils/query')

async function list(req, res, next) {
  try {
    const userId = toObjectId(req.user.userId)
    const pagination = paginationFromQuery(req.query, 20)
    const filter = { $or: [{ userId }, { customerId: userId }] }
    const [rows, total] = await Promise.all([
      getDatabase().collection('notifications').find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      getDatabase().collection('notifications').countDocuments(filter),
    ])
    res.set('Cache-Control', 'no-store')
    res.json({ items: withIds(rows), total, page: pagination.page, limit: pagination.limit })
  } catch (error) { next(error) }
}

async function unreadCount(req, res, next) {
  try {
    const userId = toObjectId(req.user.userId)
    const count = await getDatabase().collection('notifications').countDocuments({ $or: [{ userId }, { customerId: userId }], read: false })
    res.set('Cache-Control', 'no-store')
    res.json({ count })
  } catch (error) { next(error) }
}

async function markRead(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid notification id' })
    const result = await getDatabase().collection('notifications').updateOne(
      { _id: id, $or: [{ userId: toObjectId(req.user.userId) }, { customerId: toObjectId(req.user.userId) }] },
      { $set: { read: true, updatedAt: new Date() } }
    )
    if (!result.matchedCount) return res.status(404).json({ message: 'Notification not found' })
    res.json({ message: 'Notification marked as read' })
  } catch (error) { next(error) }
}

async function markAllRead(req, res, next) {
  try {
    const result = await getDatabase().collection('notifications').updateMany(
      { $or: [{ userId: toObjectId(req.user.userId) }, { customerId: toObjectId(req.user.userId) }], read: false },
      { $set: { read: true, updatedAt: new Date() } }
    )
    res.json({ message: 'Notifications marked as read', updated: result.modifiedCount })
  } catch (error) { next(error) }
}

module.exports = { list, unreadCount, markRead, markAllRead }
