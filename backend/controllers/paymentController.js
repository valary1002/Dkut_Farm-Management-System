const { getDatabase } = require('../config/database')
const { toObjectId, withIds } = require('../utils/mongo')
const { transitionOrder } = require('../utils/orderState')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

let cachedAccessToken = null
let accessTokenExpiresAt = 0

function normalizePhone(phone) {
  const value = String(phone || '').replace(/\s+/g, '')
  if (value.startsWith('+254')) return value.slice(1)
  if (value.startsWith('0')) return `254${value.slice(1)}`
  return value
}

async function requestStkPush({ amount, phone, accountReference }) {
  const { MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY, MPESA_CALLBACK_URL } = process.env
  if (![MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY, MPESA_CALLBACK_URL].every(Boolean)) return { sent: false, message: 'Payment recorded. Add Daraja M-Pesa settings to enable the STK prompt.' }
  const baseUrl = process.env.MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke'
  if (!cachedAccessToken || accessTokenExpiresAt <= Date.now() + 30_000) {
    const credentials = Buffer.from(`${MPESA_CONSUMER_KEY}:${MPESA_CONSUMER_SECRET}`).toString('base64')
    const tokenResponse = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${credentials}` } })
    const token = await tokenResponse.json()
    if (!tokenResponse.ok || !token.access_token) throw new Error(token.errorMessage || 'Unable to authenticate with M-Pesa')
    cachedAccessToken = token.access_token
    accessTokenExpiresAt = Date.now() + Number(token.expires_in || 3600) * 1000
  }
  const timestamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
  const password = Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString('base64')
  const stkResponse = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, { method: 'POST', headers: { Authorization: `Bearer ${cachedAccessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ BusinessShortCode: MPESA_SHORTCODE, Password: password, Timestamp: timestamp, TransactionType: 'CustomerPayBillOnline', Amount: Math.max(1, Math.round(amount)), PartyA: normalizePhone(phone), PartyB: MPESA_SHORTCODE, PhoneNumber: normalizePhone(phone), CallBackURL: MPESA_CALLBACK_URL, AccountReference: accountReference, TransactionDesc: 'DKUT Farm produce purchase' }) })
  const result = await stkResponse.json()
  if (!stkResponse.ok || result.ResponseCode !== '0') throw new Error(result.errorMessage || result.ResponseDescription || 'M-Pesa STK request failed')
  return { sent: true, checkoutRequestId: result.CheckoutRequestID, message: 'An M-Pesa STK prompt has been sent to your phone.' }
}

async function create(req, res, next) {
  try {
    const { phoneNumber } = req.body
    const orderId = toObjectId(req.params.orderId)
    const order = orderId && await getDatabase().collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && order.customerId.toString() !== req.user.userId) return res.status(403).json({ message: 'You cannot pay for this order' })
    if (String(order.status).toUpperCase() !== 'PENDING' || ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())) {
      return res.status(409).json({ message: 'This order is not awaiting payment' })
    }
    if (!phoneNumber || !/^254[17]\d{8}$/.test(normalizePhone(phoneNumber))) return res.status(400).json({ message: 'A valid M-Pesa phone number is required' })
    const db = getDatabase()
    const amount = Number(order.totalAmount)
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Order total is invalid' })
    if (!Number.isInteger(amount) || amount > 150000) return res.status(400).json({ message: 'M-Pesa supports whole-KES payments up to KES 150,000. Choose pay on delivery or contact the farm.' })
    const lockUntil = new Date(Date.now() + 2 * 60 * 1000)
    const lock = await db.collection('orders').updateOne(
      { _id: orderId, status: order.status, $or: [{ mpesaRequestLockUntil: { $exists: false } }, { mpesaRequestLockUntil: { $lt: new Date() } }] },
      { $set: { mpesaRequestLockUntil: lockUntil } }
    )
    if (lock.matchedCount !== 1) return res.status(409).json({ message: 'An M-Pesa prompt is already being sent for this order. Please wait a moment.' })
    try {
      const existingPayment = await db.collection('payments').findOne({ orderId }, { sort: { createdAt: -1 } })
      let paymentId
      if (existingPayment) {
        paymentId = existingPayment._id
        await db.collection('payments').updateOne(
          { _id: paymentId },
          { $set: { amount, paymentMethod: 'MPESA', phoneNumber: normalizePhone(phoneNumber), status: 'PENDING', providerReference: null, failureReason: null, updatedAt: new Date() } }
        )
      } else {
        const result = await db.collection('payments').insertOne({ orderId, amount, paymentMethod: 'MPESA', phoneNumber: normalizePhone(phoneNumber), status: 'PENDING', createdAt: new Date() })
        paymentId = result.insertedId
      }
      let stk
      try { stk = await requestStkPush({ amount, phone: phoneNumber, accountReference: orderId.toString() }) } catch (error) {
        await db.collection('payments').updateOne({ _id: paymentId }, { $set: { status: 'FAILED', failureReason: error.message, updatedAt: new Date() } })
        return res.status(502).json({ message: error.message })
      }
      if (!stk.sent) return res.status(503).json({ message: stk.message })
      await db.collection('payments').updateOne({ _id: paymentId }, { $set: { providerReference: stk.checkoutRequestId, stkPromptSent: true, updatedAt: new Date() } })
      await db.collection('orders').updateOne({ _id: orderId }, { $set: { paymentStatus: 'PENDING', updatedAt: new Date() } })
      res.status(201).json({ id: paymentId.toString(), orderId: orderId.toString(), amount, status: 'PENDING', stkPromptSent: true, message: stk.message })
    } finally {
      await db.collection('orders').updateOne({ _id: orderId, mpesaRequestLockUntil: lockUntil }, { $unset: { mpesaRequestLockUntil: '' } })
    }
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
      { $set: { status: 'SUCCESS', paidAt: new Date(), confirmedBy: toObjectId(req.user.userId) } }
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
    if (req.user.role === 'CUSTOMER' && order.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view payments for this order' })
    }
    const rows = await getDatabase().collection('payments').find({ orderId }).sort({ createdAt: -1 }).toArray()
    res.json(withIds(rows))
  } catch (error) { next(error) }
}
async function all(req, res, next) { try { const rows = await getDatabase().collection('payments').find().sort({ createdAt: -1 }).toArray(); res.json(withIds(rows)) } catch (error) { next(error) } }
async function updateStatus(req, res, next) { try { const changes = { status: req.body.status, providerReference: req.body.providerReference }; if (req.body.status === 'SUCCESS') changes.paidAt = new Date(); await getDatabase().collection('payments').updateOne({ _id: toObjectId(req.params.id) }, { $set: changes }); res.json({ message: 'Payment status updated' }) } catch (error) { next(error) } }
async function callback(req, res, next) {
 try {
  const callback = req.body?.Body?.stkCallback
  if (callback?.CheckoutRequestID) {
    const db = getDatabase()
    const metadata = callback.CallbackMetadata?.Item || []
    const receipt = metadata.find((item) => item.Name === 'MpesaReceiptNumber')?.Value
    const callbackAmount = metadata.find((item) => item.Name === 'Amount')?.Value
    const candidate = await db.collection('payments').findOne({ providerReference: callback.CheckoutRequestID, status: 'PENDING' })
    const amountMatches = candidate && Number(callbackAmount) === Number(candidate.amount)
    const providerSuccess = Number(callback.ResultCode) === 0
    const amountMismatch = providerSuccess && !amountMatches
    const resultCode = amountMismatch ? 1 : Number(callback.ResultCode)
    const payment = await db.collection('payments').findOneAndUpdate(
      { providerReference: callback.CheckoutRequestID, status: 'PENDING' },
      { $set: { status: resultCode === 0 ? 'SUCCESS' : 'FAILED', providerResultCode: resultCode, providerResultDescription: amountMismatch ? 'M-Pesa paid amount does not match the saved order amount' : callback.ResultDesc, ...(resultCode === 0 ? { paidAt: new Date(), ...(receipt ? { receiptNumber: receipt } : {}) } : {}), updatedAt: new Date() } },
      { includeResultMetadata: false, returnDocument: 'after' }
    )
    if (resultCode === 0 && payment?.orderId) {
      const order = await db.collection('orders').findOne({ _id: payment.orderId })
      if (order && String(order.status).toUpperCase() === 'PENDING') {
        await db.collection('orders').updateOne(
          { _id: payment.orderId, status: order.status },
          { $set: { paymentStatus: 'PAID', confirmedAt: new Date(), updatedAt: new Date() } }
        )
        await transitionOrder(payment.orderId, 'CONFIRMED', { changedBy: 'system', note: 'M-Pesa payment confirmed by callback' })
      }
      invalidateDashboardCache()
    } else if (resultCode !== 0 && payment?.orderId) {
      await db.collection('orders').updateOne(
        { _id: payment.orderId },
        { $set: { paymentStatus: 'FAILED', updatedAt: new Date() } }
      )
      invalidateDashboardCache()
    }
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' })
 } catch (error) {
   next(error)
 }
}

async function statusForOrder(req, res, next) {
  try {
    const orderId = toObjectId(req.params.orderId)
    const db = getDatabase()
    const order = orderId && await db.collection('orders').findOne({ _id: orderId })
    if (!order) return res.status(404).json({ message: 'Order not found' })
    if (req.user.role === 'CUSTOMER' && order.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'You cannot view payment status for this order' })
    }
    const payment = await db.collection('payments').findOne({ orderId }, { sort: { createdAt: -1 }, projection: { status: 1, amount: 1, receiptNumber: 1, providerResultDescription: 1, updatedAt: 1 } })
    res.json({ orderId: orderId.toString(), orderStatus: order.status, paymentStatus: order.paymentStatus, payment })
  } catch (error) { next(error) }
}

module.exports = { create, confirm, listForOrder, all, updateStatus, callback, statusForOrder }
