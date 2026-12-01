const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { transitionOrder } = require('../utils/orderState')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

let cachedAccessToken = null
let accessTokenExpiresAt = 0

function normalizePhone(phone) {
  let value = String(phone || '').trim().replace(/\s+/g, '')
  if (/^0[17]\d{8}$/.test(value)) value = `254${value.slice(1)}`
  else value = value.replace(/^\+/, '')
  return /^254[17]\d{8}$/.test(value) ? value : null
}

function mpesaTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).reduce((values, part) => {
    if (part.type !== 'literal') values[part.type] = part.value
    return values
  }, {})
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`
}

function mpesaBaseUrl() {
  return process.env.MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke'
}

async function getAccessToken() {
  const { MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET } = process.env
  if (!MPESA_CONSUMER_KEY || !MPESA_CONSUMER_SECRET) {
    throw Object.assign(new Error('M-Pesa is not configured on the server'), { statusCode: 503 })
  }
  if (cachedAccessToken && accessTokenExpiresAt > Date.now() + 30_000) return cachedAccessToken

  const credentials = Buffer.from(`${MPESA_CONSUMER_KEY}:${MPESA_CONSUMER_SECRET}`).toString('base64')
  const response = await fetch(`${mpesaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
  })
  const result = await response.json()
  if (!response.ok || !result.access_token) {
    throw Object.assign(new Error('Unable to authenticate with M-Pesa'), { statusCode: 502 })
  }
  cachedAccessToken = result.access_token
  accessTokenExpiresAt = Date.now() + Number(result.expires_in || 3600) * 1000
  return cachedAccessToken
}

function requireMpesaSettings() {
  if (![process.env.MPESA_SHORTCODE, process.env.MPESA_PASSKEY, process.env.MPESA_CALLBACK_URL].every(Boolean)) {
    throw Object.assign(new Error('M-Pesa payment settings are incomplete on the server'), { statusCode: 503 })
  }
}

async function requestStkPush({ amount, phone, accountReference }) {
  requireMpesaSettings()
  const token = await getAccessToken()
  const timestamp = mpesaTimestamp()
  const password = Buffer.from(`${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64')
  const response = await fetch(`${mpesaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: amount,
      PartyA: phone,
      PartyB: process.env.MPESA_SHORTCODE,
      PhoneNumber: phone,
      CallBackURL: process.env.MPESA_CALLBACK_URL,
      AccountReference: accountReference,
      TransactionDesc: 'DKUT Farm produce purchase',
    }),
  })
  const result = await response.json()
  if (!response.ok || String(result.ResponseCode) !== '0' || !result.CheckoutRequestID) {
    throw Object.assign(new Error(result.errorMessage || result.ResponseDescription || 'M-Pesa could not start the payment prompt'), { statusCode: 502 })
  }
  return result
}

async function create(req, res, next) {
  const db = getDatabase()
  let orderId
  let lockUntil
  try {
    const rawOrderId = req.body.orderId || req.params.orderId
    orderId = toObjectId(rawOrderId)
    if (!orderId) return res.status(400).json({ message: 'A valid orderId is required' })
    const order = await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && String(order.customerId) !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot pay for this order' })
    }
    if (String(order.status).toUpperCase() !== 'PENDING' || ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())) {
      return res.status(409).json({ message: 'This order is not awaiting payment' })
    }

    const phone = normalizePhone(req.body.phone || req.body.phoneNumber)
    if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan M-Pesa number: 07XXXXXXXX, 01XXXXXXXX, 2547XXXXXXXX, or +2547XXXXXXXX.' })
    const amount = Math.round(Number(order.totalAmount))
    if (!Number.isFinite(amount) || amount < 1) return res.status(400).json({ message: 'Order total must be at least KES 1' })
    if (amount > 150000) return res.status(400).json({ message: 'M-Pesa supports payments up to KES 150,000. Choose pay on delivery or contact the farm.' })

    const reusablePayment = await db.collection('payments').findOne(
      { orderId, status: 'PENDING', checkoutRequestId: { $exists: true, $ne: null } },
      { sort: { createdAt: -1 } }
    )
    const reusableAt = reusablePayment?.requestedAt || reusablePayment?.createdAt
    if (reusablePayment && reusableAt && Date.now() - new Date(reusableAt).getTime() < 2 * 60 * 1000) {
      return res.json({
        id: reusablePayment._id.toString(),
        orderId: orderId.toString(),
        checkoutRequestId: reusablePayment.checkoutRequestId,
        amount: reusablePayment.amount,
        phoneLast4: reusablePayment.phoneNumber ? String(reusablePayment.phoneNumber).slice(-4) : null,
        status: 'PENDING',
        stkPromptSent: true,
        reused: true,
        message: 'An M-Pesa prompt is already active. Check your phone to complete it.',
      })
    }

    lockUntil = new Date(Date.now() + 2 * 60 * 1000)
    const lock = await db.collection('orders').updateOne(
      { _id: orderId, status: order.status, $or: [{ mpesaRequestLockUntil: { $exists: false } }, { mpesaRequestLockUntil: { $lt: new Date() } }] },
      { $set: { mpesaRequestLockUntil: lockUntil } }
    )
    if (lock.matchedCount !== 1) {
      return res.status(409).json({ message: 'An M-Pesa prompt is already being sent for this order. Please wait a moment.' })
    }

    const pendingWithoutRequest = await db.collection('payments').findOne(
      { orderId, status: 'PENDING', $and: [{ checkoutRequestId: { $exists: false } }, { providerReference: { $exists: false } }] },
      { sort: { createdAt: -1 } }
    )
    const paymentFields = {
      amount,
      paymentMethod: 'MPESA',
      phoneNumber: phone,
      requestedAt: new Date(),
      status: 'PENDING',
      updatedAt: new Date(),
    }
    let paymentId
    if (pendingWithoutRequest) {
      paymentId = pendingWithoutRequest._id
      await db.collection('payments').updateOne({ _id: paymentId }, { $set: paymentFields })
    } else {
      const inserted = await db.collection('payments').insertOne({ orderId, ...paymentFields, createdAt: new Date() })
      paymentId = inserted.insertedId
    }

    try {
      const result = await requestStkPush({
        amount,
        phone,
        accountReference: String(order.orderNumber || orderId.toString().slice(-8)).slice(0, 12),
      })
      await db.collection('payments').updateOne(
        { _id: paymentId },
        { $set: { checkoutRequestId: result.CheckoutRequestID, providerReference: result.CheckoutRequestID, merchantRequestId: result.MerchantRequestID, updatedAt: new Date() } }
      )
      await db.collection('orders').updateOne(
        { _id: orderId },
        { $set: { paymentMethod: 'MPESA', paymentStatus: 'PENDING', phoneNumber: phone, updatedAt: new Date() } }
      )
      res.status(201).json({
        id: paymentId.toString(),
        orderId: orderId.toString(),
        checkoutRequestId: result.CheckoutRequestID,
        amount,
        status: 'PENDING',
        stkPromptSent: true,
        message: 'An M-Pesa STK prompt has been sent to your phone.',
      })
    } catch (error) {
      await db.collection('payments').updateOne(
        { _id: paymentId, status: 'PENDING' },
        { $set: { status: 'FAILED', providerResultDescription: error.message, updatedAt: new Date() } }
      )
      await db.collection('orders').updateOne(
        { _id: orderId, status: 'PENDING', paymentStatus: { $nin: ['PAID', 'SUCCESS'] } },
        { $set: { paymentStatus: 'FAILED', updatedAt: new Date() } }
      )
      res.status(error.statusCode || 502).json({ message: error.message })
    }
  } catch (error) {
    next(error)
  } finally {
    if (orderId && lockUntil) {
      await db.collection('orders').updateOne({ _id: orderId, mpesaRequestLockUntil: lockUntil }, { $unset: { mpesaRequestLockUntil: '' } }).catch(() => {
        console.error('Unable to release M-Pesa request lock', { orderId: orderId.toString() })
      })
    }
  }
}

function callbackValue(items, name) {
  return Array.isArray(items) ? items.find((item) => item?.Name === name)?.Value : undefined
}

function parseTransactionDate(value) {
  const digits = String(value || '')
  if (!/^\d{14}$/.test(digits)) return undefined
  return new Date(`${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}T${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12, 14)}+03:00`)
}

async function settleOrderPaid(payment) {
  const db = getDatabase()
  const order = await db.collection('orders').findOne({ _id: payment.orderId })
  if (!order) return
  if (String(order.status).toUpperCase() === 'CANCELLED') {
    await db.collection('orders').updateOne({ _id: order._id }, { $set: { paymentStatus: 'REFUND_PENDING', updatedAt: new Date() } })
    await db.collection('payments').updateOne({ _id: payment._id }, { $set: { status: 'REFUND_PENDING', updatedAt: new Date() } })
  } else {
    await db.collection('orders').updateOne(
      { _id: order._id },
      { $set: { paymentStatus: 'PAID', paymentMethod: 'MPESA', confirmedAt: order.confirmedAt || new Date(), updatedAt: new Date() } }
    )
    if (String(order.status).toUpperCase() === 'PENDING') {
      await transitionOrder(order._id, 'CONFIRMED', { changedBy: 'system', note: 'M-Pesa payment confirmed' })
    }
  }
  invalidateDashboardCache()
}

async function settleOrderFailed(payment) {
  const db = getDatabase()
  await db.collection('orders').updateOne(
    { _id: payment.orderId, status: 'PENDING', paymentStatus: { $nin: ['PAID', 'SUCCESS'] } },
    { $set: { paymentStatus: 'FAILED', updatedAt: new Date() } }
  )
  invalidateDashboardCache()
}

async function applyCallback(callback) {
  const checkoutRequestId = callback.CheckoutRequestID
  const resultCode = Number(callback.ResultCode)
  const db = getDatabase()
  const payment = await db.collection('payments').findOne({
    $or: [{ checkoutRequestId }, { providerReference: checkoutRequestId }],
  })
  if (!payment) {
    console.warn('Unmatched M-Pesa callback', { checkoutRequestId, resultCode })
    return
  }

  const items = Array.isArray(callback.CallbackMetadata?.Item) ? callback.CallbackMetadata.Item : []
  const receiptNumber = callbackValue(items, 'MpesaReceiptNumber')
  const callbackAmount = Number(callbackValue(items, 'Amount'))
  const callbackPhone = callbackValue(items, 'PhoneNumber')
  const phoneMatches = callbackPhone === undefined || normalizePhone(callbackPhone) === normalizePhone(payment.phoneNumber)
  const amountMatches = Number.isFinite(callbackAmount) && callbackAmount === Number(payment.amount)
  const success = resultCode === 0 && amountMatches && phoneMatches
  const effectiveResultCode = success ? 0 : (resultCode === 0 ? 1 : resultCode)
  const failureMessage = resultCode === 0 && !amountMatches
    ? 'M-Pesa paid amount does not match the saved payment amount'
    : resultCode === 0 && !phoneMatches
      ? 'M-Pesa payer number does not match the saved payment number'
      : String(callback.ResultDesc || 'M-Pesa payment was not completed')

  if (payment.status === 'PENDING') {
    const update = {
      status: success ? 'SUCCESS' : 'FAILED',
      providerResultCode: effectiveResultCode,
      providerResultDescription: success ? String(callback.ResultDesc || 'Payment completed') : failureMessage,
      updatedAt: new Date(),
    }
    if (success) {
      update.paidAt = new Date()
      if (receiptNumber) update.receiptNumber = String(receiptNumber)
      const transactionDate = parseTransactionDate(callbackValue(items, 'TransactionDate'))
      if (transactionDate) update.transactionDate = transactionDate
      if (callbackPhone !== undefined) update.phoneNumber = normalizePhone(callbackPhone)
    }
    const updated = await db.collection('payments').findOneAndUpdate(
      { _id: payment._id, status: 'PENDING' },
      { $set: update },
      { returnDocument: 'after', includeResultMetadata: false }
    )
    if (!updated) return
    Object.assign(payment, updated)
  } else if (success && ['SUCCESS', 'PAID', 'REFUND_PENDING'].includes(String(payment.status).toUpperCase())) {
    const update = {}
    if (receiptNumber && !payment.receiptNumber) update.receiptNumber = String(receiptNumber)
    const transactionDate = parseTransactionDate(callbackValue(items, 'TransactionDate'))
    if (transactionDate && !payment.transactionDate) update.transactionDate = transactionDate
    if (Object.keys(update).length) {
      await db.collection('payments').updateOne({ _id: payment._id }, { $set: { ...update, updatedAt: new Date() } })
      Object.assign(payment, update)
    }
  } else if (payment.status !== 'SUCCESS' && payment.status !== 'PAID' && payment.status !== 'REFUND_PENDING') {
    return
  }

  if (success || ['SUCCESS', 'PAID', 'REFUND_PENDING'].includes(String(payment.status).toUpperCase())) {
    console.info('M-Pesa callback processed', { orderId: payment.orderId.toString(), checkoutRequestId, resultCode: 0 })
    await settleOrderPaid(payment)
  } else {
    console.info('M-Pesa callback processed', { orderId: payment.orderId.toString(), checkoutRequestId, resultCode: effectiveResultCode })
    await settleOrderFailed(payment)
  }
}

async function callback(req, res) {
  const stkCallback = req.body?.Body?.stkCallback
  const checkoutRequestId = typeof stkCallback?.CheckoutRequestID === 'string' ? stkCallback.CheckoutRequestID : null
  const resultCode = Number(stkCallback?.ResultCode)
  res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' })
  if (!checkoutRequestId || !Number.isFinite(resultCode)) return

  setImmediate(() => {
    applyCallback(stkCallback).catch(() => {
      console.error('M-Pesa callback processing failed', { checkoutRequestId, resultCode })
    })
  })
}

async function queryStkStatus(payment) {
  requireMpesaSettings()
  const token = await getAccessToken()
  const timestamp = mpesaTimestamp()
  const password = Buffer.from(`${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64')
  const response = await fetch(`${mpesaBaseUrl()}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: payment.checkoutRequestId || payment.providerReference,
    }),
  })
  const result = await response.json()
  if (!response.ok || String(result.ResponseCode) !== '0') {
    throw Object.assign(new Error(result.errorMessage || result.ResponseDescription || 'Unable to query M-Pesa payment status'), { statusCode: 502 })
  }
  return result
}

async function refreshPaymentFromQuery(payment) {
  const db = getDatabase()
  if (String(payment.status).toUpperCase() !== 'PENDING' || !payment.checkoutRequestId) return payment
  const requestedAt = new Date(payment.requestedAt || payment.createdAt).getTime()
  const lastQueryAt = new Date(payment.lastQueryAt || 0).getTime()
  if (Date.now() - requestedAt < 30_000 || Date.now() - lastQueryAt < 20_000) return payment

  const claimed = await db.collection('payments').updateOne(
    { _id: payment._id, status: 'PENDING', $or: [{ lastQueryAt: { $exists: false } }, { lastQueryAt: { $lte: new Date(Date.now() - 20_000) } }] },
    { $set: { lastQueryAt: new Date(), updatedAt: new Date() } }
  )
  if (claimed.matchedCount !== 1) return payment

  const result = await queryStkStatus(payment)
  if (!Number.isFinite(Number(result.ResultCode))) return payment
  if (Number(result.ResultCode) === 0) {
    const receiptNumber = result.MpesaReceiptNumber || result.ReceiptNumber
    const updated = await db.collection('payments').findOneAndUpdate(
      { _id: payment._id, status: 'PENDING' },
      { $set: { status: 'SUCCESS', providerResultCode: 0, providerResultDescription: result.ResultDesc || 'Payment completed', paidAt: new Date(), ...(receiptNumber ? { receiptNumber: String(receiptNumber) } : {}), updatedAt: new Date() } },
      { returnDocument: 'after', includeResultMetadata: false }
    )
    if (updated) await settleOrderPaid(updated)
  } else {
    const updated = await db.collection('payments').findOneAndUpdate(
      { _id: payment._id, status: 'PENDING' },
      { $set: { status: 'FAILED', providerResultCode: Number(result.ResultCode), providerResultDescription: String(result.ResultDesc || 'M-Pesa payment was not completed'), updatedAt: new Date() } },
      { returnDocument: 'after', includeResultMetadata: false }
    )
    if (updated) await settleOrderFailed(updated)
  }
  return db.collection('payments').findOne({ _id: payment._id })
}

async function statusForMpesaOrder(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const db = getDatabase()
    const order = orderId && await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && String(order.customerId) !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view payment status for this order' })
    }

    let payment = await db.collection('payments').findOne({ orderId }, { sort: { createdAt: -1 } })
    if (payment?.status === 'PENDING' && payment.checkoutRequestId) {
      try {
        payment = await refreshPaymentFromQuery(payment)
      } catch {
        console.warn('M-Pesa status query unavailable', { orderId: orderId.toString() })
        payment.message = 'Waiting for M-Pesa confirmation. The status check will be retried.'
      }
    }
    const savedStatus = String(payment?.status || order.paymentStatus).toUpperCase()
    const paid = ['PAID', 'SUCCESS', 'REFUND_PENDING'].includes(savedStatus)
    const failed = String(payment?.status || order.paymentStatus).toUpperCase() === 'FAILED'
    res.json({
      orderId: orderId.toString(),
      orderStatus: order.status,
      paymentStatus: paid ? 'paid' : failed ? 'failed' : 'pending',
      status: paid ? 'paid' : failed ? 'failed' : 'pending',
      amount: payment?.amount ?? Math.round(Number(order.totalAmount)),
      receiptNumber: payment?.receiptNumber || null,
      phoneLast4: payment?.phoneNumber ? String(payment.phoneNumber).slice(-4) : null,
      message: savedStatus === 'REFUND_PENDING'
        ? 'Payment was received for this cancelled order. A refund is pending.'
        : payment?.providerResultDescription || payment?.message || null,
    })
  } catch (error) { next(error) }
}

async function confirm(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const db = getDatabase()
    const order = orderId && await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    const payment = await db.collection('payments').findOne({ orderId })
    if (!payment) return res.status(404).json({ message: 'Payment record not found for this order' })
    await db.collection('payments').updateOne(
      { _id: payment._id },
      { $set: { status: 'SUCCESS', paidAt: new Date(), confirmedBy: toObjectId(req.user.userId), updatedAt: new Date() } }
    )
    await db.collection('orders').updateOne(
      { _id: orderId },
      { $set: { paymentStatus: 'PAID', confirmedAt: new Date(), confirmedBy: toObjectId(req.user.userId), updatedAt: new Date() } }
    )
    invalidateDashboardCache()
    await transitionOrder(orderId, 'CONFIRMED', { changedBy: `admin:${req.user.userId}`, note: 'Payment confirmed by administrator' })
    res.json({ message: 'Payment confirmed', orderId: orderId.toString(), status: 'SUCCESS' })
  } catch (error) { next(error) }
}

async function listForOrder(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const order = orderId && await getDatabase().collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && String(order.customerId) !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view payments for this order' })
    }
    const rows = await getDatabase().collection('payments').find({ orderId }).sort({ createdAt: -1 }).toArray()
    res.json(withIds(rows.map((row) => {
      const { phoneNumber, ...safeRow } = row
      return { ...safeRow, phoneLast4: phoneNumber ? String(phoneNumber).slice(-4) : null }
    })))
  } catch (error) { next(error) }
}

async function all(req, res, next) {
  try {
    const rows = await getDatabase().collection('payments').find().sort({ createdAt: -1 }).toArray()
    res.json(withIds(rows.map((row) => {
      const { phoneNumber, ...safeRow } = row
      return { ...safeRow, phoneLast4: phoneNumber ? String(phoneNumber).slice(-4) : null }
    })))
  } catch (error) { next(error) }
}

async function updateStatus(req, res, next) {
  try {
    const changes = { status: req.body.status, providerReference: req.body.providerReference }
    if (req.body.status === 'SUCCESS') changes.paidAt = new Date()
    await getDatabase().collection('payments').updateOne({ _id: toObjectId(req.params.id) }, { $set: changes })
    res.json({ message: 'Payment status updated' })
  } catch (error) { next(error) }
}

async function statusForOrder(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const order = orderId && await getDatabase().collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && String(order.customerId) !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view payment status for this order' })
    }
    const payment = await getDatabase().collection('payments').findOne({ orderId }, { sort: { createdAt: -1 }, projection: { status: 1, amount: 1, receiptNumber: 1, providerResultDescription: 1, updatedAt: 1 } })
    res.json({ orderId: orderId.toString(), orderStatus: order.status, paymentStatus: order.paymentStatus, payment })
  } catch (error) { next(error) }
}

function config(req, res) {
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ mpesaEnv: process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox' })
}

module.exports = { create, confirm, listForOrder, all, updateStatus, callback, statusForOrder, statusForMpesaOrder, config, normalizePhone, mpesaTimestamp }
