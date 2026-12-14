const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { paginationFromQuery } = require('../utils/query')

async function create(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    if (!orderId) return res.status(400).json({ message: 'A valid order is required' })
    const order = await getDatabase().collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    const deliveryDestination = order.deliveryDestination || order.deliveryAddress
    if (!String(deliveryDestination || '').trim()) return res.status(400).json({ message: 'The order has no delivery destination' })
    const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())
    const cod = String(order.paymentMethod).toUpperCase() === 'CASH_ON_DELIVERY'
    if (String(order.status).toUpperCase() !== 'CONFIRMED' || (!paid && !cod)) {
      return res.status(409).json({ message: 'A delivery can be scheduled only for a confirmed, deliverable order' })
    }
    const result = await getDatabase().collection('deliveries').insertOne({
      orderId,
      deliveryAddress: String(deliveryDestination).trim().slice(0, 500),
      deliveryDestination: String(deliveryDestination).trim().slice(0, 500),
      deliveryStatus: order.status,
      assignedTo: String(req.body.assignedTo || '').trim().slice(0, 120),
      scheduledAt: req.body.scheduledAt ? new Date(req.body.scheduledAt) : undefined,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    res.status(201).json({ id: result.insertedId.toString(), deliveryDestination, message: 'Delivery created' })
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A delivery already exists for this order' })
    next(error)
  }
}

async function mine(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const order = orderId && await getDatabase().collection('orders').findOne({
      _id: orderId,
      customerId: toObjectId(req.user.userId),
    })
    const delivery = order && await getDatabase().collection('deliveries').findOne({ orderId })
    res.json(delivery ? withIds([{ ...delivery, deliveryDestination: order.deliveryDestination || delivery.deliveryDestination || delivery.deliveryAddress || order.deliveryAddress, deliveryStatus: order.status }])[0] : null)
  } catch (error) { next(error) }
}

async function all(req, res, next) {
  try {
    const db = getDatabase()
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const [rows, total] = await Promise.all([db.collection('deliveries').aggregate([
      { $sort: { createdAt: -1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $lookup: { from: 'orders', localField: 'orderId', foreignField: '_id', as: 'order' } },
      { $set: { order: { $arrayElemAt: ['$order', 0] } } },
      { $set: {
        deliveryStatus: { $ifNull: ['$order.status', '$deliveryStatus'] },
        deliveryDestination: { $ifNull: ['$order.deliveryDestination', { $ifNull: ['$deliveryDestination', { $ifNull: ['$deliveryAddress', '$order.deliveryAddress'] }] }] },
      } },
      { $project: { order: 0 } },
    ]).toArray(), hasPagination ? db.collection('deliveries').countDocuments() : Promise.resolve(0)])
    const items = withIds(rows)
    res.json(hasPagination ? { items, total, page: pagination.page, limit: pagination.limit } : items)
  } catch (error) { next(error) }
}

module.exports = { create, mine, all }
