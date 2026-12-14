const { getDatabase, getClient } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { transitionOrder, restoreStockForCancellation, normalizeStatus, notifyStatus } = require('../utils/orderState')
const { paginationFromQuery } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')
const { isValidQuantity } = require('../utils/quantity')
const { resolveImageUrl } = require('../utils/produceImages')
const { validateDeliveryLocation } = require('../utils/deliveryLocations')

async function create(req, res, next) {
  const useTransactions = process.env.MONGODB_TRANSACTIONS === 'true'
  const session = useTransactions ? getClient().startSession() : null
  try {
    const { items, phoneNumber } = req.body
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: 'At least one order item is required' })
    const deliveryDetails = validateDeliveryLocation(req.body.deliveryLocation, req.body.deliveryBuilding)
    if (deliveryDetails.error) return res.status(400).json({ message: deliveryDetails.error })
    const db = getDatabase()
    let createdOrder
    let total = 0
    const executeOrder = async (activeSession) => {
      const options = activeSession ? { session: activeSession } : {}
      const prepared = []
      for (const item of items) {
        const productId = toObjectId(item.produceId)
        const quantityKg = Number(item.quantityKg)
        if (!productId || !Number.isFinite(quantityKg) || quantityKg <= 0) throw Object.assign(new Error('Each order quantity must be greater than zero'), { statusCode: 400 })
        const product = productId && await db.collection('produce').findOne({ _id: productId, status: 'ACTIVE', isPublished: { $ne: false }, isDeleted: { $ne: true } }, options)
        if (!product || Number(product.inventory?.quantityAvailable) < quantityKg) throw Object.assign(new Error('Produce unavailable or insufficient stock'), { statusCode: 400 })
        if (!isValidQuantity(quantityKg, product.unit)) throw Object.assign(new Error('Order quantity must match the selected unit'), { statusCode: 400 })
        const subtotal = Number(product.sellingPrice) * quantityKg
        total += subtotal
        prepared.push({ produceId: productId, produceName: product.name, unit: product.unit, quantityKg, unitPrice: Number(product.sellingPrice), subtotal, imageUrl: resolveImageUrl(product) })
      }
      const now = new Date()
      const order = { customerId: toObjectId(req.user.userId), totalAmount: total, status: 'CONFIRMED', paymentStatus: 'PENDING', statusHistory: [{ status: 'PENDING', changedAt: now, changedBy: 'system', note: 'Order placed' }, { status: 'CONFIRMED', changedAt: now, changedBy: 'system', note: 'Cash on delivery order accepted' }], paymentMethod: 'CASH_ON_DELIVERY', phoneNumber, ...deliveryDetails, deliveryAddress: deliveryDetails.deliveryDestination, items: prepared, createdAt: now, updatedAt: now }
      const result = await db.collection('orders').insertOne(order, options)
      createdOrder = result.insertedId
      await db.collection('payments').insertOne({ orderId: createdOrder, amount: total, paymentMethod: 'CASH_ON_DELIVERY', phoneNumber, status: 'PENDING', createdAt: new Date() }, options)
      for (const item of prepared) {
        const stockFilter = { _id: item.produceId, 'inventory.quantityAvailable': { $gte: item.quantityKg } }
        const stockUpdate = await db.collection('produce').updateOne(stockFilter, { $inc: { 'inventory.quantityAvailable': -item.quantityKg }, $set: { 'inventory.updatedAt': new Date() } }, options)
        if (stockUpdate.matchedCount !== 1) throw Object.assign(new Error('Produce unavailable or insufficient stock'), { statusCode: 400 })
      }
    }
    if (useTransactions) await session.withTransaction(() => executeOrder(session))
    else await executeOrder(null)
    invalidateDashboardCache()
    res.status(201).json({ orderId: createdOrder.toString(), totalAmount: total, status: 'CONFIRMED', paymentStatus: 'PENDING', paymentMethod: 'CASH_ON_DELIVERY' })
  } catch (error) { next(error) } finally { if (session) await session.endSession() }
}
async function mine(req, res, next) {
  try {
    const db = getDatabase()
    const filter = { customerId: toObjectId(req.user.userId) }
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 25)
    const pipeline = [
      { $match: filter },
      { $sort: { createdAt: -1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $lookup: { from: 'payments', let: { orderId: '$_id' }, pipeline: [{ $match: { $expr: { $eq: ['$orderId', '$$orderId'] } } }, { $sort: { createdAt: -1 } }, { $limit: 1 }, { $project: { status: 1, paymentMethod: 1, receiptNumber: 1, phoneNumber: 1, checkoutRequestId: 1, providerReference: 1 } }], as: 'latestPayment' } },
      { $set: { _payment: { $arrayElemAt: ['$latestPayment', 0] } } },
      { $set: {
        paymentStatus: { $ifNull: ['$paymentStatus', { $ifNull: ['$_payment.status', 'PENDING'] }] },
        paymentMethod: { $ifNull: ['$paymentMethod', { $ifNull: ['$_payment.paymentMethod', 'CASH_ON_DELIVERY'] }] },
        paymentReceiptNumber: '$_payment.receiptNumber',
        paymentPhoneLast4: {
          $let: {
            vars: { phone: { $ifNull: ['$_payment.phoneNumber', ''] } },
            in: { $substrCP: ['$$phone', { $max: [0, { $subtract: [{ $strLenCP: '$$phone' }, 4] }] }, 4] },
          },
        },
        paymentRecordStatus: '$_payment.status',
        hasCheckoutRequestId: { $cond: [{ $or: [{ $ne: ['$_payment.checkoutRequestId', null] }, { $ne: ['$_payment.providerReference', null] }] }, true, false] },
      } },
      { $project: { latestPayment: 0, _payment: 0, phoneNumber: 0 } },
    ]
    const [rows, total] = await Promise.all([
      db.collection('orders').aggregate(pipeline).toArray(),
      hasPagination ? db.collection('orders').countDocuments(filter) : Promise.resolve(0),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    const orders = withIds(rows)
    res.json(hasPagination ? { items: orders, total } : orders)
  } catch (error) { next(error) }
}
async function detail(req, res, next) {
  try {
    const db = getDatabase()
    const orderId = toObjectId(req.params.id)
    if (!orderId) return res.status(400).json({ message: 'Invalid order id' })
    const order = await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && order.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view this order' })
    }
    const [customer, payment] = await Promise.all([
      db.collection('users').findOne({ _id: order.customerId }),
      db.collection('payments').findOne({ orderId }, { sort: { createdAt: -1 } }),
    ])
    const paymentStatus = order.paymentStatus || (payment?.status === 'SUCCESS' ? 'PAID' : payment?.status || 'PENDING')
    const safePayment = payment ? {
      paymentMethod: payment.paymentMethod || order.paymentMethod,
      paymentStatus: payment.status,
      amount: payment.amount,
      receiptNumber: payment.receiptNumber || null,
      phoneLast4: payment.phoneNumber ? String(payment.phoneNumber).slice(-4) : null,
    } : null
    const safeOrder = withIds([order])[0]
    delete safeOrder.phoneNumber
    res.json({
      ...safeOrder,
      customerName: customer?.fullName,
      paymentStatus,
      payment: safePayment,
      statusHistory: Array.isArray(order.statusHistory) ? order.statusHistory : [{
        status: normalizeStatus(order.status),
        changedAt: order.createdAt,
        changedBy: 'system',
        note: 'Order placed',
      }],
    })
  } catch (error) { next(error) }
}
async function all(req, res, next) {
  try {
    const db = getDatabase()
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const pipeline = [
      { $sort: { createdAt: -1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customer' } },
      { $lookup: { from: 'payments', let: { orderId: '$_id' }, pipeline: [{ $match: { $expr: { $eq: ['$orderId', '$$orderId'] } } }, { $sort: { createdAt: -1 } }, { $limit: 1 }, { $project: { status: 1, paymentMethod: 1, receiptNumber: 1, phoneNumber: 1, checkoutRequestId: 1, providerReference: 1 } }], as: 'latestPayment' } },
      { $set: { _payment: { $arrayElemAt: ['$latestPayment', 0] } } },
      { $set: {
        customerName: { $arrayElemAt: ['$customer.fullName', 0] },
        paymentStatus: { $ifNull: ['$paymentStatus', { $ifNull: ['$_payment.status', 'PENDING'] }] },
        paymentMethod: { $ifNull: ['$paymentMethod', '$_payment.paymentMethod'] },
        paymentReceiptNumber: '$_payment.receiptNumber',
        paymentPhoneLast4: {
          $let: {
            vars: { phone: { $ifNull: ['$_payment.phoneNumber', ''] } },
            in: { $substrCP: ['$$phone', { $max: [0, { $subtract: [{ $strLenCP: '$$phone' }, 4] }] }, 4] },
          },
        },
        paymentRecordStatus: '$_payment.status',
        hasCheckoutRequestId: { $cond: [{ $or: [{ $ne: ['$_payment.checkoutRequestId', null] }, { $ne: ['$_payment.providerReference', null] }] }, true, false] },
      } },
      { $project: { customer: 0, latestPayment: 0, _payment: 0, phoneNumber: 0 } },
    ]
    const [rows, total] = await Promise.all([
      db.collection('orders').aggregate(pipeline).toArray(),
      hasPagination ? db.collection('orders').countDocuments() : Promise.resolve(0),
    ])
    if (hasPagination) res.set('X-Total-Count', String(total))
    const orders = withIds(rows)
    res.json(hasPagination ? { items: orders, total } : orders)
  } catch (error) { next(error) }
}
async function updateDeliveryStatus(req, res, next) {
  try {
    const db = getDatabase()
    const orderId = toObjectId(req.params.id)
    if (!orderId) return res.status(400).json({ message: 'Invalid order id' })
    const status = normalizeStatus(req.body.status)
    if (!['OUT_FOR_DELIVERY', 'DELIVERED'].includes(status)) {
      return res.status(400).json({ message: 'Delivery status must be OUT_FOR_DELIVERY or DELIVERED' })
    }
    const changedBy = `${req.user.role === 'ADMIN' ? 'admin' : 'staff'}:${req.user.userId}`
    const updated = await transitionOrder(orderId, status, {
      changedBy,
      note: String(req.body.note || '').trim().slice(0, 500),
      cashCollected: req.body.cashCollected === true,
    })
    if (status === 'DELIVERED' && String(updated.paymentMethod).toUpperCase() === 'CASH_ON_DELIVERY' && updated.paymentStatus === 'PAID') {
      const paidAt = updated.cashCollectedAt || new Date()
      const payment = await db.collection('payments').findOne({ orderId }, { sort: { createdAt: -1 } })
      if (payment) {
        await db.collection('payments').updateOne({ _id: payment._id }, { $set: { status: 'SUCCESS', paidAt, confirmedBy: toObjectId(req.user.userId), updatedAt: new Date() } })
      } else {
        await db.collection('payments').insertOne({ orderId, amount: updated.totalAmount, paymentMethod: 'CASH_ON_DELIVERY', status: 'SUCCESS', paidAt, confirmedBy: toObjectId(req.user.userId), createdAt: paidAt, updatedAt: paidAt })
      }
    }
    res.json({ message: `Order marked ${status.toLowerCase().replaceAll('_', ' ')}`, order: withIds([updated])[0] })
  } catch (error) { next(error) }
}

async function checkout(req, res, next) {
  const useTransactions = process.env.MONGODB_TRANSACTIONS === 'true'
  const session = useTransactions ? getClient().startSession() : null
  let checkoutKey = ''
  try {
    const deliveryDetails = validateDeliveryLocation(req.body.deliveryLocation, req.body.deliveryBuilding)
    if (deliveryDetails.error) return res.status(400).json({ message: deliveryDetails.error })
    const db = getDatabase()
    const customerId = toObjectId(req.user.userId)
    checkoutKey = String(req.body.checkoutKey || '').trim()
    if (checkoutKey && !/^[a-zA-Z0-9-]{8,100}$/.test(checkoutKey)) {
      return res.status(400).json({ message: 'Checkout key is invalid' })
    }
    if (checkoutKey) {
      const existingOrder = await db.collection('orders').findOne({ customerId, checkoutKey })
      if (existingOrder) {
        if (String(existingOrder.status).toUpperCase() !== 'PENDING' || ['PAID', 'SUCCESS'].includes(String(existingOrder.paymentStatus).toUpperCase())) {
          return res.status(409).json({ message: 'This checkout has already been completed. Start a new checkout for a new order.' })
        }
        return res.json({
          orderId: existingOrder._id.toString(),
          orderNumber: existingOrder.orderNumber,
          subtotalAmount: existingOrder.subtotalAmount,
          deliveryFee: existingOrder.deliveryFee,
          totalAmount: existingOrder.totalAmount,
          status: existingOrder.status,
          paymentStatus: existingOrder.paymentStatus,
          paymentMethod: existingOrder.paymentMethod,
          items: existingOrder.items || [],
          deliveryAddress: existingOrder.deliveryAddress,
          deliveryLocation: existingOrder.deliveryLocation,
          deliveryBuilding: existingOrder.deliveryBuilding,
          deliveryDestination: existingOrder.deliveryDestination,
          phoneNumber: existingOrder.phoneNumber,
          reused: true,
        })
      }
    }
    const cart = await db.collection('carts').findOne({ customerId })
    if (!cart?.items?.length) return res.status(400).json({ message: 'Cart is empty' })
    const farmSettings = await db.collection('farm_settings').findOne({ _id: 'global' }, { projection: { deliveryFee: 1 } })
    const configuredDeliveryFee = Number(farmSettings?.deliveryFee || 0)
    const deliveryFee = Number.isFinite(configuredDeliveryFee) ? Math.max(0, configuredDeliveryFee) : 0
    const { phoneNumber = '' } = req.body
    let createdOrder
    let orderTotal = 0
    let orderSubtotalAmount = 0
    const execute = async (activeSession) => {
      const options = activeSession ? { session: activeSession } : {}
      const prepared = []
      let subtotalAmount = 0
      for (const cartItem of cart.items) {
        const quantity = Number(cartItem.quantity)
        const produceId = toObjectId(cartItem.produceId)
        const produce = produceId && await db.collection('produce').findOne({ _id: produceId, status: 'ACTIVE', isPublished: { $ne: false }, isDeleted: { $ne: true } }, options)
        if (!produce) throw Object.assign(new Error('One or more cart items are no longer available'), { statusCode: 409 })
        if (!isValidQuantity(quantity, produce.unit)) throw Object.assign(new Error(`${produce.name} quantity must match the selected unit`), { statusCode: 400 })
        if (Number(produce.inventory?.quantityAvailable || 0) < quantity) throw Object.assign(new Error(`${produce.name} has only ${produce.inventory.quantityAvailable} ${produce.unit} available`), { statusCode: 409 })
        const unitPrice = Number(produce.sellingPrice)
        const subtotal = unitPrice * quantity
        subtotalAmount += subtotal
        prepared.push({ produceId, produceName: produce.name, unit: produce.unit, quantityKg: quantity, unitPrice, subtotal, imageUrl: resolveImageUrl(produce) })
      }
      orderSubtotalAmount = Math.round(subtotalAmount * 100) / 100
      orderTotal = Math.round((orderSubtotalAmount + deliveryFee) * 100) / 100
      const paymentMethod = req.body.paymentMethod === 'MPESA' ? 'MPESA' : 'CASH_ON_DELIVERY'
      const isCashOnDelivery = paymentMethod === 'CASH_ON_DELIVERY'
      const order = {
        customerId,
        ...(checkoutKey ? { checkoutKey } : {}),
        subtotalAmount: orderSubtotalAmount,
        deliveryFee,
        totalAmount: orderTotal,
        status: isCashOnDelivery ? 'CONFIRMED' : 'PENDING',
        paymentStatus: 'PENDING',
        statusHistory: [
          { status: 'PENDING', changedAt: new Date(), changedBy: 'system', note: 'Order placed' },
          ...(isCashOnDelivery ? [{ status: 'CONFIRMED', changedAt: new Date(), changedBy: 'system', note: 'Cash on delivery order accepted' }] : []),
        ],
        paymentMethod,
        ...deliveryDetails,
        deliveryAddress: deliveryDetails.deliveryDestination,
        phoneNumber: String(phoneNumber).trim(),
        items: prepared,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      const inserted = await db.collection('orders').insertOne(order, options)
      createdOrder = inserted.insertedId
      order.orderNumber = createdOrder.toString().slice(-8).toUpperCase()
      await db.collection('orders').updateOne({ _id: createdOrder }, { $set: { orderNumber: order.orderNumber } }, options)
      await db.collection('payments').insertOne({ orderId: createdOrder, amount: order.totalAmount, paymentMethod: order.paymentMethod, phoneNumber: order.phoneNumber, status: 'PENDING', createdAt: new Date() }, options)
      for (const item of prepared) {
        const stockUpdate = await db.collection('produce').updateOne({ _id: item.produceId, 'inventory.quantityAvailable': { $gte: item.quantityKg } }, { $inc: { 'inventory.quantityAvailable': -item.quantityKg }, $set: { 'inventory.updatedAt': new Date() } }, options)
        if (stockUpdate.matchedCount !== 1) throw Object.assign(new Error('Produce stock changed during checkout'), { statusCode: 409 })
      }
      await db.collection('carts').updateOne({ customerId }, { $set: { items: [], updatedAt: new Date() } }, options)
    }
    if (useTransactions) await session.withTransaction(() => execute(session))
    else await execute(null)
    invalidateDashboardCache()
    const created = await db.collection('orders').findOne({ _id: createdOrder })
    res.status(201).json({
      orderId: createdOrder.toString(),
      orderNumber: created.orderNumber,
      subtotalAmount: orderSubtotalAmount,
      deliveryFee,
      totalAmount: orderTotal,
      status: created.status,
      paymentStatus: created.paymentStatus,
      paymentMethod: created.paymentMethod,
      items: created.items,
      deliveryAddress: created.deliveryAddress,
      deliveryLocation: created.deliveryLocation,
      deliveryBuilding: created.deliveryBuilding,
      deliveryDestination: created.deliveryDestination,
      phoneNumber: created.phoneNumber,
    })
  } catch (error) {
    if (error.code === 11000 && checkoutKey) {
      try {
        const existingOrder = await getDatabase().collection('orders').findOne({ customerId: toObjectId(req.user.userId), checkoutKey })
        if (existingOrder && String(existingOrder.status).toUpperCase() === 'PENDING') {
          return res.json({
            orderId: existingOrder._id.toString(),
            orderNumber: existingOrder.orderNumber,
            subtotalAmount: existingOrder.subtotalAmount,
            deliveryFee: existingOrder.deliveryFee,
            totalAmount: existingOrder.totalAmount,
            status: existingOrder.status,
            paymentStatus: existingOrder.paymentStatus,
            paymentMethod: existingOrder.paymentMethod,
            items: existingOrder.items || [],
            deliveryAddress: existingOrder.deliveryAddress,
            deliveryLocation: existingOrder.deliveryLocation,
            deliveryBuilding: existingOrder.deliveryBuilding,
            deliveryDestination: existingOrder.deliveryDestination,
            phoneNumber: existingOrder.phoneNumber,
            reused: true,
          })
        }
      } catch (lookupError) {
        return next(lookupError)
      }
    }
    next(error)
  } finally { if (session) await session.endSession() }
}

async function cancelForCustomer(req, res, next) {
  const useTransactions = process.env.MONGODB_TRANSACTIONS === 'true'
  const session = useTransactions ? getClient().startSession() : null
  try {
    const db = getDatabase()
    const orderId = toObjectId(req.params.id)
    const order = orderId && await db.collection('orders').findOne({ _id: orderId, customerId: toObjectId(req.user.userId) })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (!['PENDING', 'CONFIRMED'].includes(normalizeStatus(order.status))) {
      return res.status(409).json({ message: 'This order can no longer be cancelled' })
    }
    const paid = ['SUCCESS', 'PAID'].includes(String(order.paymentStatus).toUpperCase())
    const execute = async (activeSession) => {
      const options = activeSession ? { session: activeSession } : {}
      for (const item of order.items || []) {
        await db.collection('produce').updateOne(
          { _id: item.produceId },
          { $inc: { 'inventory.quantityAvailable': Number(item.quantityKg || 0) }, $set: { 'inventory.updatedAt': new Date() } },
          options
        )
      }
      const now = new Date()
      const history = Array.isArray(order.statusHistory) ? order.statusHistory : []
      await db.collection('orders').updateOne(
        { _id: orderId },
        { $set: { status: 'CANCELLED', paymentStatus: paid ? 'REFUND_PENDING' : (order.paymentStatus || 'PENDING'), statusHistory: [...history, { status: 'CANCELLED', changedAt: now, changedBy: `customer:${req.user.userId}`, note: 'Cancelled by customer' }], updatedAt: now } },
        options
      )
      await db.collection('payments').updateMany(
        { orderId },
        { $set: { ...(paid ? { status: 'REFUND_PENDING' } : {}), cancelledAt: now, updatedAt: now } },
        options
      )
    }
    if (useTransactions) await session.withTransaction(() => execute(session))
    else await execute(null)
    invalidateDashboardCache()
    const updated = await db.collection('orders').findOne({ _id: orderId })
    res.json({ message: 'Order cancelled', order: withIds([updated])[0] })
  } catch (error) { next(error) } finally { if (session) await session.endSession() }
}

async function cancelForAdmin(req, res, next) {
  try {
    const orderId = toObjectId(req.params.id)
    if (!orderId) return res.status(400).json({ message: 'Invalid order id' })
    const db = getDatabase()
    const order = await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (['DELIVERED', 'CANCELLED'].includes(normalizeStatus(order.status))) {
      return res.status(409).json({ message: 'Delivered or cancelled orders cannot be cancelled' })
    }
    const now = new Date()
    const paid = ['SUCCESS', 'PAID'].includes(String(order.paymentStatus).toUpperCase())
    const updated = await db.collection('orders').findOneAndUpdate(
      { _id: orderId, status: order.status },
      {
        $set: { status: 'CANCELLED', paymentStatus: paid ? 'REFUND_PENDING' : order.paymentStatus || 'PENDING', updatedAt: now },
        $push: { statusHistory: { status: 'CANCELLED', changedAt: now, changedBy: `admin:${req.user.userId}`, note: String(req.body.note || 'Cancelled by administrator').trim().slice(0, 500) } },
      },
      { returnDocument: 'after', includeResultMetadata: false }
    )
    if (!updated) return res.status(409).json({ message: 'Order changed while cancellation was being applied. Refresh and try again.' })
    await restoreStockForCancellation(order)
    await db.collection('payments').updateMany(
      { orderId },
      { $set: { ...(paid ? { status: 'REFUND_PENDING' } : {}), cancelledAt: now, updatedAt: now } }
    )
    void notifyStatus(updated, 'CANCELLED')
    invalidateDashboardCache()
    res.json({ message: 'Order cancelled', order: withIds([updated])[0] })
  } catch (error) { next(error) }
}

async function receiveOrder(req, res, next) {
  try {
    const orderId = toObjectId(req.params.id)
    const order = orderId && await getDatabase().collection('orders').findOne({ _id: orderId, customerId: toObjectId(req.user.userId) })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (normalizeStatus(order.status) !== 'OUT_FOR_DELIVERY') return res.status(409).json({ message: 'You can confirm receipt only while the order is out for delivery' })
    const updated = await transitionOrder(orderId, 'DELIVERED', { changedBy: `customer:${req.user.userId}`, note: 'Customer confirmed receipt' })
    res.json({ message: 'Order received', order: withIds([updated])[0] })
  } catch (error) { next(error) }
}

async function reportProblem(req, res, next) {
  try {
    const orderId = toObjectId(req.params.id)
    const db = getDatabase()
    const order = orderId && await db.collection('orders').findOne({ _id: orderId, customerId: toObjectId(req.user.userId) })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    await db.collection('orders').updateOne({ _id: orderId }, { $set: { problemReported: true, problemNote: String(req.body.note || '').trim(), problemReportedAt: new Date(), updatedAt: new Date() } })
    res.json({ message: 'Problem reported to the administrator' })
  } catch (error) { next(error) }
}

async function attention(req, res, next) {
  try {
    const db = getDatabase()
    const cutoff = new Date(Date.now() - Number(process.env.ORDER_AUTO_DELIVER_DAYS || 3) * 24 * 60 * 60 * 1000)
    const rows = await db.collection('orders').find({
      $or: [
        { problemReported: true },
        { paymentStatus: 'REFUND_PENDING' },
        { status: 'OUT_FOR_DELIVERY', outForDeliveryAt: { $lte: cutoff } },
      ],
    }).sort({ updatedAt: -1 }).limit(100).toArray()
    res.json(withIds(rows))
  } catch (error) { next(error) }
}

module.exports = { create, mine, detail, all, checkout, cancelForCustomer, cancelForAdmin, updateDeliveryStatus, receiveOrder, reportProblem, attention }
