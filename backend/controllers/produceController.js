const { Produce } = require('../models')
const { toObjectId, withId, withIds } = require('../utils/mongo')
const { paginationFromQuery, escapedRegex } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')

async function list(req, res, next) {
  try {
    const filter = { status: 'ACTIVE' }
    const search = String(req.query.search || '').trim()
    if (search) {
      const regex = new RegExp(escapedRegex(search), 'i')
      filter.$or = [{ name: regex }, { category: regex }, { description: regex }]
    }
    const pagination = paginationFromQuery(req.query, 50)
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    let query = Produce.find(filter)
      .select({ name: 1, category: 1, description: 1, imageUrl: 1, sellingPrice: 1, unit: 1, status: 1, inventory: 1, createdAt: 1 })
      .sort({ name: 1 })
    if (hasPagination) query = query.skip(pagination.skip).limit(pagination.limit)
    const [rows, total] = await Promise.all([
      query.lean(),
      hasPagination ? Produce.countDocuments(filter) : Promise.resolve(null),
    ])
    if (hasPagination) {
      res.set('X-Total-Count', String(total))
    }
    res.set('Cache-Control', 'private, max-age=60')
    res.set('Vary', 'Authorization')
    res.json(withIds(rows).map(({ inventory, ...produce }) => ({ ...produce, quantityAvailable: inventory?.quantityAvailable ?? 0, lowStockThreshold: inventory?.lowStockThreshold ?? 10 })))
  } catch (error) { next(error) }
}

async function create(req, res, next) {
  try {
    const { name, category, description, imageUrl, sellingPrice, unit = 'kg', quantity = 0, lowStockThreshold = 10 } = req.body
    const quantityNumber = Number(quantity)
    const thresholdNumber = Number(lowStockThreshold)
    if (!Number.isFinite(quantityNumber) || quantityNumber < 0 || !Number.isFinite(thresholdNumber) || thresholdNumber < 0) return res.status(400).json({ message: 'Inventory quantities must be non-negative numbers' })
    const produce = await Produce.create({ name, category, description, imageUrl, sellingPrice, unit, status: 'ACTIVE', inventory: { quantityAvailable: quantityNumber, lowStockThreshold: thresholdNumber, updatedAt: new Date() } })
    invalidateDashboardCache()
    res.status(201).json({ id: produce._id.toString(), message: 'Produce created' })
  } catch (error) { next(error) }
}

async function update(req, res, next) {
  try {
    const { name, category, description, imageUrl, sellingPrice, unit, status } = req.body
    const changes = Object.fromEntries(Object.entries({ name, category, description, imageUrl, sellingPrice, unit, status }).filter(([, value]) => value !== undefined))
    changes.updatedAt = new Date()
    await Produce.updateOne({ _id: toObjectId(req.params.id) }, { $set: changes })
    invalidateDashboardCache()
    res.json({ message: 'Produce updated' })
  } catch (error) { next(error) }
}

async function remove(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid produce id' })
    const referenced = await require('../config/database').getDatabase().collection('orders').findOne({ 'items.produceId': id }, { projection: { _id: 1 } })
    if (referenced) return res.status(409).json({ message: 'Produce cannot be deleted because it is referenced by an order' })
    const result = await Produce.deleteOne({ _id: id })
    if (result.deletedCount !== 1) return res.status(404).json({ message: 'Produce not found' })
    invalidateDashboardCache()
    res.status(204).send()
  } catch (error) { next(error) }
}

module.exports = { list, create, update, remove }
