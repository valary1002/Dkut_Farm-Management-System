const { getDatabase } = require('../config/database')
const { invalidateDashboardCache } = require('./dashboardCache')
const { createMailTransport, isEmailConfigured } = require('./email')

const ALLOWED = {
  PENDING: ['CANCELLED'],
  CONFIRMED: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  PROCESSING: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
}

function normalizeStatus(status) {
  return String(status || 'PENDING').toUpperCase().replace(/-/g, '_')
}

function isAllowed(from, to) {
  return (ALLOWED[from] || []).includes(to)
}

async function notifyStatus(order, nextStatus) {
  let db
  try {
    db = getDatabase()
    await db.collection('notifications').insertOne({
      userId: order.customerId,
      relatedOrderId: order._id,
      type: 'order_status',
      title: `Order ${order._id.toString()} updated`,
      message: `Your order is now ${nextStatus.toLower?.() || String(nextStatus).toLowerCase().replaceAll('_', ' ')}.`,
      read: false,
      createdAt: new Date(),
    })
  } catch (error) {
    console.error('In-app order notification failed:', error)
  }

  try {
    const user = await db.collection('users').findOne({ _id: order.customerId }, { projection: { email: 1, preferences: 1 } })
    const statusLabel = nextStatus.toLowerCase().replaceAll('_', ' ')
    const notifications = []
    if (user?.preferences?.emailNotifications !== false && user?.email && isEmailConfigured()) {
      notifications.push(createMailTransport().sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: user.email,
        subject: `DKUT Farm order ${statusLabel}`,
        text: `Your order #${order._id} status is now ${statusLabel}.`,
      }).catch((error) => console.error('Email order status notification failed:', error)))
    }
    await Promise.all(notifications)
  } catch (error) {
    console.error('Unable to prepare order status notifications:', error)
  }
}

async function transitionOrder(orderId, nextStatus, options = {}) {
  const db = getDatabase()
  const normalized = normalizeStatus(nextStatus)
  const order = await db.collection('orders').findOne({ _id: orderId })
  if (!order) {
    const error = new Error('Order not found')
    error.statusCode = 404
    throw error
  }

  const current = normalizeStatus(order.status)
  if (current === normalized) return order

  if (!isAllowed(current, normalized)) {
    const error = new Error(`Invalid status transition: ${current} -> ${normalized}`)
    error.statusCode = 409
    throw error
  }

  const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())
  const cashOnDelivery = String(order.paymentMethod).toUpperCase() === 'CASH_ON_DELIVERY'
  if (normalized === 'OUT_FOR_DELIVERY' && !paid && !cashOnDelivery) {
    const error = new Error('Payment must be completed before delivery')
    error.statusCode = 409
    throw error
  }
  if (normalized === 'DELIVERED' && !paid && !(cashOnDelivery && options.cashCollected === true)) {
    const error = new Error(cashOnDelivery ? 'Confirm cash collection before marking this order delivered' : 'Unpaid orders cannot be marked delivered')
    error.statusCode = 409
    throw error
  }

  const now = new Date()
  const entry = {
    status: normalized,
    changedAt: now,
    changedBy: options.changedBy || 'system',
    note: options.note || '',
  }
  const changes = { status: normalized, updatedAt: now }
  if (normalized === 'OUT_FOR_DELIVERY') changes.outForDeliveryAt = now
  if (normalized === 'DELIVERED') changes.deliveredAt = now
  if (normalized === 'DELIVERED' && cashOnDelivery && options.cashCollected) {
    changes.paymentStatus = 'PAID'
    changes.cashCollectedAt = now
    changes.confirmedAt = now
  }
  const updated = await db.collection('orders').findOneAndUpdate(
    { _id: orderId, status: order.status },
    { $set: changes, $push: { statusHistory: entry } },
    { returnDocument: 'after', includeResultMetadata: false }
  )
  if (!updated) {
    const error = new Error('Order changed while the status update was being applied. Refresh and try again.')
    error.statusCode = 409
    throw error
  }
  invalidateDashboardCache()
  void notifyStatus(updated, normalized)
  return updated
}

async function restoreStockForCancellation(order) {
  const db = getDatabase()
  for (const item of order.items || []) {
    await db.collection('produce').updateOne(
      { _id: item.produceId },
      { $inc: { 'inventory.quantityAvailable': Number(item.quantityKg || 0) }, $set: { 'inventory.updatedAt': new Date() } }
    )
  }
}

module.exports = { ALLOWED, normalizeStatus, transitionOrder, restoreStockForCancellation, notifyStatus }
