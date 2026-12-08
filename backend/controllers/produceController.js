const { resolveImagePublicId, resolveImageUrl } = require('../utils/produceImages')
const { isValidQuantity } = require('../utils/quantity')
const { Produce } = require('../models')
const { toObjectId, withId, withIds } = require('../utils/mongo')
const { paginationFromQuery, escapedRegex } = require('../utils/query')
const { invalidateDashboardCache } = require('../utils/dashboardCache')
const { getDatabase } = require('../config/database')
const { cloudinary, isCloudinaryConfigured } = require('../utils/cloudinary')

const units = ['kg', 'g', 'bag', 'crate', 'bunch', 'piece', 'litre', 'tray', 'liters', 'bunches', 'bags', 'boxes', 'units']

function normalizedProduce(row) {
  const produce = withId(row)
  const imagePublicId = resolveImagePublicId(produce)
  const imageUrl = resolveImageUrl(produce)
  const quantityAvailable = Number(produce.inventory?.quantityAvailable ?? 0)
  const lowStockThreshold = Number(produce.inventory?.lowStockThreshold ?? 10)
  return {
    ...produce,
    image: { url: imageUrl, publicId: imagePublicId },
    imageUrl,
    imagePublicId,
    isPublished: produce.isPublished !== false,
    specifications: produce.specifications || '',
    quantityAvailable,
    lowStockThreshold,
    available: produce.status === 'ACTIVE' && produce.isPublished !== false && quantityAvailable > 0,
    availability: quantityAvailable <= 0 ? 'OUT_OF_STOCK' : quantityAvailable <= lowStockThreshold ? 'LOW_STOCK' : 'IN_STOCK',
  }
}

function validateProduce(input, creating = false, existingUnit) {
  const errors = []
  if (input.name !== undefined || creating) {
    const name = String(input.name || '').trim()
    if (name.length < 2 || name.length > 80) errors.push('Produce name must be between 2 and 80 characters')
  }
  if (input.category !== undefined || creating) {
    if (!String(input.category || '').trim()) errors.push('Category is required')
  }
  if (input.description !== undefined || input.specifications !== undefined || creating) {
    if (!String(input.description || input.specifications || '').trim()) errors.push('Description or specifications is required')
  }
  if (input.sellingPrice !== undefined || creating) {
    const price = Number(input.sellingPrice)
    if (!Number.isFinite(price) || price <= 0 || Math.abs(price * 100 - Math.round(price * 100)) > 1e-8) errors.push('Price must be greater than zero and have no more than 2 decimal places')
  }
  if (input.unit !== undefined && !units.includes(String(input.unit))) errors.push('Select a supported unit of measurement')
  if (input.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(String(input.status).toUpperCase())) errors.push('Status must be ACTIVE or INACTIVE')
  if (input.quantity !== undefined) {
    const quantity = Number(input.quantity)
    if (!isValidQuantity(quantity, input.unit || existingUnit || 'kg', true)) errors.push('Available quantity must be non-negative and match the selected unit')
  }
  if (input.isPublished !== undefined && typeof input.isPublished !== 'boolean') errors.push('Published must be true or false')
  return errors
}

async function list(req, res, next) {
  try {
    const filter = { status: 'ACTIVE', isDeleted: { $ne: true }, isPublished: { $ne: false } }
    const category = String(req.query.category || '').trim()
    if (category && category !== 'ALL') filter.category = category
    if (String(req.query.inStock || '').toLowerCase() === 'true') filter['inventory.quantityAvailable'] = { $gt: 0 }
    const search = String(req.query.search || '').trim()
    if (search) {
      const regex = new RegExp(escapedRegex(search), 'i')
      filter.$or = [{ name: regex }, { category: regex }, { description: regex }]
    }
    const pagination = paginationFromQuery(req.query, 50)
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined
    let query = Produce.find(filter)
      .select({ name: 1, category: 1, description: 1, specifications: 1, image: 1, imageUrl: 1, imagePublicId: 1, images: 1, photo: 1, picture: 1, secure_url: 1, sellingPrice: 1, unit: 1, status: 1, isPublished: 1, inventory: 1, createdAt: 1 })
      .sort({ createdAt: -1, name: 1 })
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
    res.json(rows.map(normalizedProduce))
  } catch (error) { next(error) }
}

async function categories(req, res, next) {
  try {
    const filter = req.user?.role === 'ADMIN'
      ? { isDeleted: { $ne: true } }
      : { status: 'ACTIVE', isPublished: { $ne: false }, isDeleted: { $ne: true } }
    const values = await Produce.distinct('category', filter)
    res.set('Cache-Control', 'private, max-age=60')
    res.json(values.filter(Boolean).sort((first, second) => first.localeCompare(second)))
  } catch (error) { next(error) }
}

async function adminList(req, res, next) {
  try {
    const filter = { isDeleted: { $ne: true } }
    const category = String(req.query.category || '').trim()
    const status = String(req.query.status || '').toUpperCase()
    const search = String(req.query.search || '').trim()
    if (category && category !== 'ALL') filter.category = category
    if (status === 'PUBLISHED') { filter.status = 'ACTIVE'; filter.isPublished = { $ne: false } }
    if (status === 'DRAFT') filter.isPublished = false
    if (status === 'OUT_OF_STOCK') filter['inventory.quantityAvailable'] = { $lte: 0 }
    if (search) {
      const regex = new RegExp(escapedRegex(search), 'i')
      filter.$or = [{ name: regex }, { category: regex }, { description: regex }, { specifications: regex }]
    }
    const pagination = paginationFromQuery(req.query, 50)
    const [rows, total] = await Promise.all([
      Produce.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Produce.countDocuments(filter),
    ])
    const categories = await Produce.distinct('category', { isDeleted: { $ne: true } })
    res.set('Cache-Control', 'no-store')
    res.json({ items: rows.map(normalizedProduce), total, page: pagination.page, limit: pagination.limit, categories: categories.filter(Boolean).sort((first, second) => first.localeCompare(second)) })
  } catch (error) { next(error) }
}

async function create(req, res, next) {
  try {
    const errors = validateProduce(req.body, true)
    if (errors.length) return res.status(400).json({ message: errors[0], errors })
    const { name, category, description = '', specifications = '', isPublished = true, sellingPrice, unit = 'kg', quantity = 0, lowStockThreshold = 10 } = req.body
    const imageUrl = req.body.image?.url || req.body.imageUrl || null
    const imagePublicId = req.body.image?.publicId || req.body.imagePublicId || null
    const quantityNumber = Number(quantity)
    const thresholdNumber = Number(lowStockThreshold)
    if (!Number.isFinite(quantityNumber) || quantityNumber < 0 || !Number.isFinite(thresholdNumber) || thresholdNumber < 0) return res.status(400).json({ message: 'Inventory quantities must be non-negative numbers' })
    const produce = await Produce.create({ name: String(name).trim(), category: String(category).trim(), description: String(description).trim(), specifications: String(specifications).trim(), image: { url: imageUrl, publicId: imagePublicId }, imageUrl, imagePublicId, isPublished, sellingPrice: Number(sellingPrice), unit, status: 'ACTIVE', inventory: { quantityAvailable: quantityNumber, lowStockThreshold: thresholdNumber, updatedAt: new Date() } })
    invalidateDashboardCache()
    res.status(201).json({ ...normalizedProduce(produce.toObject()), message: 'Produce created' })
  } catch (error) { next(error) }
}

async function update(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid produce id' })
    const existing = await Produce.findOne({ _id: id, isDeleted: { $ne: true } }).lean()
    if (!existing) return res.status(404).json({ message: 'Produce not found' })
    const errors = validateProduce(req.body, false, existing.unit)
    if (errors.length) return res.status(400).json({ message: errors[0], errors })
    const { name, category, description, specifications, sellingPrice, unit, status, isPublished, quantity, lowStockThreshold } = req.body
    const imageValue = req.body.image
    const hasImageChange = imageValue !== undefined || req.body.imageUrl !== undefined || req.body.imagePublicId !== undefined
    const imageUrl = (typeof imageValue === 'string' ? imageValue : imageValue?.url) ?? req.body.imageUrl
    const imagePublicId = imageValue?.publicId ?? req.body.imagePublicId
    const changes = Object.fromEntries(Object.entries({ name: name === undefined ? undefined : String(name).trim(), category: category === undefined ? undefined : String(category).trim(), description, specifications, sellingPrice: sellingPrice === undefined ? undefined : Number(sellingPrice), unit, status, isPublished }).filter(([, value]) => value !== undefined))
    if (hasImageChange) {
      changes.image = { url: imageUrl || null, publicId: imagePublicId || null }
      changes.imageUrl = imageUrl || null
      changes.imagePublicId = imagePublicId || null
    }
    if (quantity !== undefined) changes['inventory.quantityAvailable'] = Number(quantity)
    if (lowStockThreshold !== undefined) changes['inventory.lowStockThreshold'] = Number(lowStockThreshold)
    if (quantity !== undefined || lowStockThreshold !== undefined) changes['inventory.updatedAt'] = new Date()
    changes.updatedAt = new Date()
    const result = await Produce.updateOne({ _id: id, isDeleted: { $ne: true } }, { $set: changes })
    if (!result.matchedCount) return res.status(404).json({ message: 'Produce not found' })
    const oldPublicId = resolveImagePublicId(existing)
    if (oldPublicId && imagePublicId !== undefined && oldPublicId !== imagePublicId && isCloudinaryConfigured()) {
      await cloudinary.uploader.destroy(oldPublicId).catch(() => console.warn('Unable to remove a replaced produce image from Cloudinary'))
    }
    invalidateDashboardCache()
    const updated = await Produce.findById(id).lean()
    res.json({ ...normalizedProduce(updated), message: 'Produce updated' })
  } catch (error) { next(error) }
}

async function publish(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid produce id' })
    if (typeof req.body.isPublished !== 'boolean') return res.status(400).json({ message: 'isPublished must be true or false' })
    const result = await Produce.findOneAndUpdate({ _id: id, isDeleted: { $ne: true } }, { $set: { isPublished: req.body.isPublished, status: 'ACTIVE', updatedAt: new Date() } }, { new: true }).lean()
    if (!result) return res.status(404).json({ message: 'Produce not found' })
    invalidateDashboardCache()
    res.json({ ...normalizedProduce(result), message: req.body.isPublished ? 'Produce published' : 'Produce unpublished' })
  } catch (error) { next(error) }
}

async function remove(req, res, next) {
  try {
    const id = toObjectId(req.params.id)
    if (!id) return res.status(400).json({ message: 'Invalid produce id' })
    const referenced = await require('../config/database').getDatabase().collection('orders').findOne({ 'items.produceId': id }, { projection: { _id: 1 } })
    if (referenced) return res.status(409).json({ message: 'Produce cannot be deleted because it is referenced by an order' })
    const produce = await Produce.findOne({ _id: id, isDeleted: { $ne: true } }).lean()
    if (!produce) return res.status(404).json({ message: 'Produce not found' })
    await Produce.deleteOne({ _id: id })
    const imagePublicId = resolveImagePublicId(produce)
    if (imagePublicId && isCloudinaryConfigured()) await cloudinary.uploader.destroy(imagePublicId).catch(() => console.warn('Unable to remove deleted produce image from Cloudinary'))
    invalidateDashboardCache()
    res.status(204).send()
  } catch (error) { next(error) }
}

module.exports = { list, categories, adminList, create, update, publish, remove }
