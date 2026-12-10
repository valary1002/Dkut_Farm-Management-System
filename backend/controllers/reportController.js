const { getDatabase } = require('../config/database')
const { getDashboardCache, setDashboardCache } = require('../utils/dashboardCache')
const { paginationFromQuery, escapedRegex } = require('../utils/query')

async function dashboard(req, res, next) {
  try {
    const cached = getDashboardCache()
    if (cached) {
      if (req.user.role === 'STAFF') {
        const { totalCustomers, totalSales, salesToday, salesThisWeek, salesThisMonth, salesByDay, ...staffResult } = cached
        return res.json(staffResult)
      }
      return res.json(cached)
    }

    const db = getDatabase()
    const now = new Date()
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const startWeek = new Date(startToday)
    startWeek.setDate(startToday.getDate() - startToday.getDay())
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    const paidStatuses = ['PAID', 'SUCCESS']
    const salesMatch = { status: { $in: ['CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED'] }, paymentStatus: { $in: paidStatuses } }
    const dayStart = new Date(startToday.getTime() - 6 * 24 * 60 * 60 * 1000)
    const [salesFacets, salesByDay, orderCounts, recentRows] = await Promise.all([
      db.collection('orders').aggregate([
        { $match: salesMatch },
        { $facet: {
          total: [{ $group: { _id: null, value: { $sum: '$totalAmount' } } }],
          confirmedCount: [{ $count: 'value' }],
          today: [{ $match: { confirmedAt: { $gte: startToday } } }, { $group: { _id: null, value: { $sum: '$totalAmount' } } }],
          thisWeek: [{ $match: { confirmedAt: { $gte: startWeek } } }, { $group: { _id: null, value: { $sum: '$totalAmount' } } }],
          thisMonth: [{ $match: { confirmedAt: { $gte: startMonth } } }, { $group: { _id: null, value: { $sum: '$totalAmount' } } }],
        } },
      ]).toArray(),
      db.collection('orders').aggregate([
        { $match: { ...salesMatch, confirmedAt: { $gte: dayStart } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$confirmedAt' } }, total: { $sum: '$totalAmount' } } },
        { $sort: { _id: 1 } },
      ]).toArray(),
      db.collection('orders').aggregate([
        { $facet: {
          ordersToday: [{ $match: { createdAt: { $gte: startToday } } }, { $count: 'value' }],
          awaitingPayment: [{ $match: { status: { $ne: 'CANCELLED' }, paymentStatus: { $in: ['PENDING', 'FAILED'] } } }, { $count: 'value' }],
          paidAwaitingDelivery: [{ $match: { status: { $in: ['CONFIRMED', 'PROCESSING'] }, paymentStatus: { $in: paidStatuses } } }, { $count: 'value' }],
          ordersToDeliver: [{ $match: { status: { $in: ['CONFIRMED', 'PROCESSING'] }, $or: [{ paymentStatus: { $in: paidStatuses } }, { paymentMethod: 'CASH_ON_DELIVERY' }] } }, { $count: 'value' }],
          outForDelivery: [{ $match: { status: 'OUT_FOR_DELIVERY' } }, { $count: 'value' }],
          delivered: [{ $match: { status: 'DELIVERED' } }, { $count: 'value' }],
        } },
      ]).toArray(),
      db.collection('orders').aggregate([
        { $sort: { createdAt: -1 } },
        { $limit: 10 },
        { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customer' } },
        { $lookup: { from: 'payments', let: { orderId: '$_id' }, pipeline: [{ $match: { $expr: { $eq: ['$orderId', '$$orderId'] } } }, { $sort: { createdAt: -1 } }, { $limit: 1 }, { $project: { paymentMethod: 1, status: 1, receiptNumber: 1, phoneNumber: 1 } }], as: 'latestPayment' } },
        { $set: { _payment: { $arrayElemAt: ['$latestPayment', 0] } } },
        { $project: {
          id: { $toString: '$_id' },
          customerName: { $arrayElemAt: ['$customer.fullName', 0] },
          items: 1,
          totalAmount: 1,
          status: 1,
          paymentStatus: 1,
          paymentMethod: { $ifNull: ['$paymentMethod', '$_payment.paymentMethod'] },
          paymentRecordStatus: '$_payment.status',
          receiptNumber: '$_payment.receiptNumber',
          phoneLast4: {
            $let: {
              vars: { phone: { $ifNull: ['$_payment.phoneNumber', ''] } },
              in: { $substrCP: ['$$phone', { $max: [0, { $subtract: [{ $strLenCP: '$$phone' }, 4] }] }, 4] },
            },
          },
          createdAt: 1,
          confirmedAt: 1,
        } }
      ]).toArray()
    ])
    const [totalCustomers, totalProduce, stock, lowStockItems, pendingOrders, availableJobs, pendingApplications, totalOrders] = await Promise.all([
      db.collection('users').countDocuments({ role: 'CUSTOMER' }), db.collection('produce').countDocuments({ status: 'ACTIVE' }), db.collection('produce').aggregate([{ $group: { _id: null, value: { $sum: '$inventory.quantityAvailable' } } }]).toArray(), db.collection('produce').countDocuments({ $expr: { $lte: ['$inventory.quantityAvailable', '$inventory.lowStockThreshold'] } }), db.collection('orders').countDocuments({ status: 'PENDING' }), db.collection('casual_jobs').countDocuments({ status: 'OPEN' }), db.collection('job_applications').countDocuments({ status: 'PENDING' }), db.collection('orders').countDocuments({}),
    ])
    const sales = salesFacets[0] || {}
    const values = [totalCustomers, totalProduce, stock[0]?.value || 0, lowStockItems, sales.total?.[0]?.value || 0, sales.confirmedCount?.[0]?.value || 0, pendingOrders, availableJobs, pendingApplications, totalOrders].map(Number)
    const counts = orderCounts[0] || {}
    const countValue = (key) => Number(counts[key]?.[0]?.value || 0)
    const result = {
      totalCustomers: values[0], totalProduce: values[1], availableStock: values[2], lowStockItems: values[3],
      totalSales: values[4], confirmedOrders: values[5], pendingOrders: values[6], availableJobs: values[7],
      pendingApplications: values[8], totalOrders: values[9],
      salesToday: Number(sales.today?.[0]?.value || 0),
      salesThisWeek: Number(sales.thisWeek?.[0]?.value || 0),
      salesThisMonth: Number(sales.thisMonth?.[0]?.value || 0),
      ordersToday: countValue('ordersToday'),
      awaitingPayment: countValue('awaitingPayment'),
      paidAwaitingDelivery: countValue('paidAwaitingDelivery'),
      ordersToDeliver: countValue('ordersToDeliver'),
      outForDelivery: countValue('outForDelivery'),
      delivered: countValue('delivered'),
      salesByDay: salesByDay.map(({ _id, total }) => ({ date: _id, total: Number(total || 0) })),
      recentOrders: recentRows,
    }
    setDashboardCache(result)
    if (req.user.role === 'STAFF') {
      const { totalCustomers, totalSales, salesToday, salesThisWeek, salesThisMonth, salesByDay: _sales, ...staffResult } = result
      return res.json(staffResult)
    }
    res.json(result)
  } catch (error) { next(error) }
}

async function sales(req, res, next) {
  try {
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const search = String(req.query.search || '').trim()
    const produce = String(req.query.produce || '').trim()
    const pipeline = [
      { $match: { status: { $in: ['CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED'] }, paymentStatus: { $in: ['PAID', 'SUCCESS'] } } },
      { $unwind: '$items' },
      { $lookup: { from: 'users', localField: 'customerId', foreignField: '_id', as: 'customerRecord' } },
      { $set: { customer: { $arrayElemAt: ['$customerRecord.fullName', 0] } } },
      ...(produce ? [{ $match: { 'items.produceName': produce } }] : []),
      ...(search ? [{ $match: { $or: [{ 'items.produceName': new RegExp(escapedRegex(search), 'i') }, { customer: new RegExp(escapedRegex(search), 'i') }] } }] : []),
      { $project: { orderId: { $toString: '$_id' }, produceId: { $toString: '$items.produceId' }, produceName: '$items.produceName', quantitySold: '$items.quantityKg', unit: '$items.unit', unitPrice: '$items.unitPrice', totalAmount: '$items.subtotal', status: 1, paymentStatus: 1, createdAt: 1, customer: 1 } },
      { $sort: { createdAt: -1, orderId: -1 } },
    ]
    const [result] = await getDatabase().collection('orders').aggregate([
      ...pipeline,
      { $facet: {
        items: [{ $skip: pagination.skip }, { $limit: pagination.limit }],
        total: [{ $count: 'count' }],
        summary: [{ $group: { _id: null, revenue: { $sum: '$totalAmount' }, count: { $sum: 1 }, average: { $avg: '$totalAmount' } } }],
        produces: [{ $group: { _id: '$produceName' } }, { $sort: { _id: 1 } }],
      } },
    ]).toArray()
    const items = result?.items || []
    const total = Number(result?.total?.[0]?.count || 0)
    const summary = result?.summary?.[0] || {}
    const response = { items, total, page: pagination.page, limit: pagination.limit, summary: { revenue: Number(summary.revenue || 0), count: Number(summary.count || 0), average: Number(summary.average || 0) }, produces: (result?.produces || []).map((item) => item._id).filter(Boolean) }
    res.json(hasPagination ? response : items)
  } catch (error) { next(error) }
}

module.exports = { dashboard, sales }
