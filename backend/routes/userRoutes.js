const express = require('express')
const { getDatabase } = require('../config/database')
const { toObjectId, withId, withIds } = require('../utils/mongo')
const { authenticate, authorize } = require('../middleware/authMiddleware')
const { hashPassword, comparePassword } = require('../utils/password')
const { paginationFromQuery, escapedRegex } = require('../utils/query')
const multer = require('multer')
const { cloudinary, isCloudinaryConfigured, uploadImageBuffer } = require('../utils/cloudinary')
const { validateDeliveryLocation } = require('../utils/deliveryLocations')

const router = express.Router()
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return done(new Error('Choose a JPEG, PNG or WebP profile photo'))
    }
    done(null, true)
  },
})

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await getDatabase().collection('users').findOne({ _id: toObjectId(req.user.userId) }, { projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0, avatarPublicId: 0 } })
    if (user?.preferences) delete user.preferences.smsNotifications
    res.json(user ? withId(user) : null)
  } catch (error) { next(error) }
})
router.patch('/me', authenticate, async (req, res, next) => {
  try {
    const { fullName, email, phone, deliveryAddress, deliveryLocation, deliveryBuilding, preferences } = req.body
    if (fullName !== undefined && (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120)) return res.status(400).json({ message: 'Full name must be between 1 and 120 characters' })
    if (phone !== undefined && !/^\+?[0-9\s-]{10,18}$/.test(String(phone))) return res.status(400).json({ message: 'Enter a valid phone number' })
    if (deliveryAddress !== undefined && typeof deliveryAddress !== 'string') return res.status(400).json({ message: 'Delivery address must be text' })
    let deliveryDetails
    if (deliveryLocation !== undefined || deliveryBuilding !== undefined) {
      if (deliveryLocation === null || deliveryLocation === '') {
        if (deliveryBuilding !== undefined && deliveryBuilding !== null && deliveryBuilding !== '') return res.status(400).json({ message: 'Choose a location before selecting a building' })
        deliveryDetails = { deliveryLocation: null, deliveryBuilding: null, deliveryDestination: null }
      } else {
        deliveryDetails = validateDeliveryLocation(deliveryLocation, deliveryBuilding)
        if (deliveryDetails.error) return res.status(400).json({ message: deliveryDetails.error })
      }
    }
    if (preferences !== undefined && (!preferences || typeof preferences !== 'object' || Array.isArray(preferences) || ['emailNotifications'].some((key) => preferences[key] !== undefined && typeof preferences[key] !== 'boolean'))) {
      return res.status(400).json({ message: 'Notification preferences must use true or false values' })
    }
    if (email !== undefined) {
      const normalizedEmail = String(email).trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return res.status(400).json({ message: 'A valid email address is required' })
      const existing = await getDatabase().collection('users').findOne({ email: normalizedEmail, _id: { $ne: toObjectId(req.user.userId) } })
      if (existing) return res.status(409).json({ message: 'Email is already registered' })
    }
    const changes = {
      ...(fullName === undefined ? {} : { fullName: String(fullName).trim() }),
      ...(email === undefined ? {} : { email: String(email).trim().toLowerCase() }),
      ...(phone === undefined ? {} : { phone: String(phone).trim() }),
      ...(deliveryAddress === undefined ? {} : { deliveryAddress: String(deliveryAddress).trim().slice(0, 500) }),
      ...(deliveryDetails ? { ...deliveryDetails, ...(deliveryDetails.deliveryDestination ? { deliveryAddress: deliveryDetails.deliveryDestination } : {}) } : {}),
      ...(preferences && typeof preferences === 'object' && !Array.isArray(preferences) ? { preferences: { emailNotifications: preferences.emailNotifications !== false } } : {}),
      updatedAt: new Date(),
    }
    const updated = await getDatabase().collection('users').findOneAndUpdate(
      { _id: toObjectId(req.user.userId) }, { $set: changes }, { returnDocument: 'after', includeResultMetadata: false, projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0 } }
    )
    res.json(updated ? withId(updated) : { message: 'Profile updated' })
  } catch (error) { next(error) }
})
router.post('/me/avatar', authenticate, avatarUpload.single('avatar'), async (req, res, next) => {
  let uploaded
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a JPEG, PNG or WebP image' })
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({ message: 'Image uploads are not configured' })
    }
    const userId = toObjectId(req.user.userId)
    const db = getDatabase()
    const current = await db.collection('users').findOne({ _id: userId }, { projection: { avatarPublicId: 1 } })
    try {
      uploaded = await uploadImageBuffer(req.file.buffer, {
        folder: 'dkut-farm/avatars',
        resource_type: 'image',
        transformation: [{ width: 512, height: 512, crop: 'fill', gravity: 'face', quality: 'auto', fetch_format: 'auto' }],
      })
    } catch {
      console.warn('Avatar upload failed at the image storage provider')
      return res.status(502).json({ message: 'Photo upload failed. Please try again.' })
    }
    const saved = await db.collection('users').findOneAndUpdate(
      { _id: userId },
      { $set: { avatarUrl: uploaded.secure_url, avatarPublicId: uploaded.public_id, updatedAt: new Date() } },
      { returnDocument: 'after', includeResultMetadata: false, projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0, avatarPublicId: 0 } }
    )
    if (!saved) {
      await cloudinary.uploader.destroy(uploaded.public_id).catch(() => console.warn('Unable to remove an unused profile photo from Cloudinary'))
      return res.status(404).json({ message: 'User account not found' })
    }
    if (current?.avatarPublicId) {
      try { await cloudinary.uploader.destroy(current.avatarPublicId) } catch { console.warn('Unable to remove a replaced profile photo from Cloudinary') }
    }
    res.json(withId(saved))
  } catch (error) {
    if (uploaded?.public_id) await cloudinary.uploader.destroy(uploaded.public_id).catch(() => console.warn('Unable to remove an unused profile photo from Cloudinary'))
    next(error)
  }
})
router.delete('/me/avatar', authenticate, async (req, res, next) => {
  try {
    const db = getDatabase()
    const userId = toObjectId(req.user.userId)
    const user = await db.collection('users').findOne({ _id: userId }, { projection: { avatarPublicId: 1 } })
    if (user?.avatarPublicId) {
      if (!isCloudinaryConfigured()) {
        return res.status(503).json({ message: 'Image uploads are not configured' })
      }
      let removal
      try {
        removal = await cloudinary.uploader.destroy(user.avatarPublicId)
      } catch {
        console.warn('Profile photo removal failed at the image storage provider')
        return res.status(502).json({ message: 'Profile photo could not be removed right now. Please try again.' })
      }
      if (removal.result !== 'ok' && removal.result !== 'not found') throw new Error('Cloudinary did not confirm profile photo deletion')
    }
    const updated = await db.collection('users').findOneAndUpdate(
      { _id: userId },
      { $unset: { avatarUrl: '', avatarPublicId: '' }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', includeResultMetadata: false, projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0, avatarPublicId: 0 } }
    )
    res.json(updated ? withId(updated) : { message: 'Profile photo removed', avatarUrl: '' })
  } catch (error) { next(error) }
})
router.get('/favorites', authenticate, authorize('CUSTOMER'), async (req, res, next) => {
  try {
    const user = await getDatabase().collection('users').findOne({ _id: toObjectId(req.user.userId) }, { projection: { favoriteProduceIds: 1 } })
    const ids = (user?.favoriteProduceIds || []).filter((id) => id && id.toString)
    const rows = ids.length ? await getDatabase().collection('produce').find({ _id: { $in: ids }, status: 'ACTIVE' }).toArray() : []
    res.json(withIds(rows))
  } catch (error) { next(error) }
})
router.post('/favorites/:produceId', authenticate, authorize('CUSTOMER'), async (req, res, next) => {
  try {
    const produceId = toObjectId(req.params.produceId)
    if (!produceId) return res.status(400).json({ message: 'Invalid produce id' })
    const db = getDatabase()
    const produce = await db.collection('produce').findOne({ _id: produceId, status: 'ACTIVE' }, { projection: { _id: 1 } })
    if (!produce) return res.status(404).json({ message: 'Produce item not found' })
    await db.collection('users').updateOne({ _id: toObjectId(req.user.userId) }, { $addToSet: { favoriteProduceIds: produceId }, $set: { updatedAt: new Date() } })
    res.status(201).json({ message: 'Added to favorites' })
  } catch (error) { next(error) }
})
router.delete('/favorites/:produceId', authenticate, authorize('CUSTOMER'), async (req, res, next) => {
  try {
    const produceId = toObjectId(req.params.produceId)
    if (!produceId) return res.status(400).json({ message: 'Invalid produce id' })
    await getDatabase().collection('users').updateOne({ _id: toObjectId(req.user.userId) }, { $pull: { favoriteProduceIds: produceId }, $set: { updatedAt: new Date() } })
    res.json({ message: 'Removed from favorites' })
  } catch (error) { next(error) }
})
router.get('/farm-settings', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const settings = await getDatabase().collection('farm_settings').findOne({ _id: 'global' })
    res.json(settings || { name: 'DKUT Farm', contactEmail: '', contactPhone: '', deliveryFee: 0 })
  } catch (error) { next(error) }
})
router.patch('/farm-settings', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const { name, contactEmail, contactPhone, deliveryFee } = req.body
    if (name !== undefined && !String(name).trim()) return res.status(400).json({ message: 'Farm name cannot be empty' })
    if (deliveryFee !== undefined && (!Number.isFinite(Number(deliveryFee)) || Number(deliveryFee) < 0)) return res.status(400).json({ message: 'Delivery fee must be a non-negative number' })
    if (contactEmail !== undefined && contactEmail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contactEmail).trim())) return res.status(400).json({ message: 'Enter a valid farm contact email' })
    if (contactPhone !== undefined && String(contactPhone).length > 30) return res.status(400).json({ message: 'Farm contact phone must be 30 characters or fewer' })
    const changes = {
      ...(name === undefined ? {} : { name: String(name).trim().slice(0, 120) }),
      ...(contactEmail === undefined ? {} : { contactEmail: String(contactEmail).trim().toLowerCase().slice(0, 160) }),
      ...(contactPhone === undefined ? {} : { contactPhone: String(contactPhone).trim().slice(0, 30) }),
      ...(deliveryFee === undefined ? {} : { deliveryFee: Number(deliveryFee) }),
      updatedAt: new Date(),
      updatedBy: toObjectId(req.user.userId),
    }
    const settings = await getDatabase().collection('farm_settings').findOneAndUpdate(
      { _id: 'global' }, { $set: changes, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, returnDocument: 'after', includeResultMetadata: false }
    )
    res.json(settings)
  } catch (error) { next(error) }
})
router.post('/feedback', authenticate, async (req, res, next) => {
  try {
    const message = String(req.body.message || '').trim()
    if (message.length < 5 || message.length > 2000) return res.status(400).json({ message: 'Feedback must be between 5 and 2,000 characters' })
    await getDatabase().collection('feedback').insertOne({
      customerId: toObjectId(req.user.userId),
      category: ['Suggestion', 'Problem', 'Other'].includes(req.body.category) ? req.body.category : 'Other',
      message,
      createdAt: new Date(),
    })
    res.status(201).json({ message: 'Thank you. Your feedback has been sent.' })
  } catch (error) { next(error) }
})
router.patch('/me/password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body
    if (!currentPassword || !newPassword || String(newPassword).length < 8) return res.status(400).json({ message: 'Current password and a new password of at least 8 characters are required' })
    const user = await getDatabase().collection('users').findOne({ _id: toObjectId(req.user.userId) })
    if (!user || !(await comparePassword(currentPassword, user.passwordHash))) return res.status(401).json({ message: 'Current password is incorrect' })
    await getDatabase().collection('users').updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword), updatedAt: new Date() }, $inc: { tokenVersion: 1 } })
    res.json({ message: 'Password changed successfully' })
  } catch (error) { next(error) }
})
router.get('/', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const db = getDatabase()
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined
    const pagination = paginationFromQuery(req.query, 50)
    const search = String(req.query.search || '').trim()
    const filter = search ? { $or: ['fullName', 'email', 'phone'].map((field) => ({ [field]: new RegExp(escapedRegex(search), 'i') })) } : {}
    const [rows, total] = await Promise.all([
      db.collection('users').find(filter, { projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0 } }).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).toArray(),
      hasPagination ? db.collection('users').countDocuments(filter) : Promise.resolve(0),
    ])
    const customers = withIds(rows)
    if (!hasPagination) return res.json(customers)
    res.json({ items: customers, total, page: pagination.page, limit: pagination.limit })
  } catch (error) { next(error) }
})
router.patch('/:id/status', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id)
    const status = String(req.body.status || '').toUpperCase()
    if (!id) return res.status(400).json({ message: 'Invalid user id' })
    if (!['ACTIVE', 'DISABLED'].includes(status)) return res.status(400).json({ message: 'Status must be ACTIVE or DISABLED' })
    const result = await getDatabase().collection('users').updateOne({ _id: id }, { $set: { status, updatedAt: new Date() } })
    if (!result.matchedCount) return res.status(404).json({ message: 'User not found' })
    res.json({ message: 'User status updated', status })
  } catch (error) { next(error) }
})
module.exports = router
