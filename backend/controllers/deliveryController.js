const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')

async function create(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    if (!orderId || !String(req.body.deliveryAddress || '').trim()) {
      return res.status(400).json({ message: 'A valid order and delivery address are required' })
    }
    const order = await getDatabase().collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())
    const cod = String(order.paymentMethod).toUpperCase() === 'CASH_ON_DELIVERY'
    if (String(order.status).toUpperCase() !== 'CONFIRMED' || (!paid && !cod)) {
      return res.status(409).json({ message: 'A delivery can be scheduled only for a confirmed, deliverable order' })
    }
    const result = await getDatabase().collection('deliveries').insertOne({
      orderId,
      deliveryAddress: String(req.body.deliveryAddress).trim().slice(0, 500),
      deliveryStatus: order.status,
      assignedTo: String(req.body.assignedTo || '').trim().slice(0, 120),
      scheduledAt: req.body.scheduledAt ? new Date(req.body.scheduledAt) : undefined,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    res.status(201).json({ id: result.insertedId.toString(), message: 'Delivery created' })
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
    res.json(delivery ? withIds([{ ...delivery, deliveryStatus: order.status }])[0] : null)
  } catch (error) { next(error) }
}

async function all(req, res, next) {
  try {
    const rows = await getDatabase().collection('deliveries').aggregate([
      { $sort: { createdAt: -1 } },
      { $lookup: { from: 'orders', localField: 'orderId', foreignField: '_id', as: 'order' } },
      { $set: { order: { $arrayElemAt: ['$order', 0] } } },
      { $set: { deliveryStatus: { $ifNull: ['$order.status', '$deliveryStatus'] } } },
      { $project: { order: 0 } },
    ]).toArray()
    res.json(withIds(rows))
  } catch (error) { next(error) }
}

module.exports = { create, mine, all }
