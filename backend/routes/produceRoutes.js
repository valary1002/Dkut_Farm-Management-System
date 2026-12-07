const express = require('express')
const controller = require('../controllers/produceController')
const { authenticate, optionalAuthenticate, authorize } = require('../middleware/authMiddleware')
const multer = require('multer')
const { isCloudinaryConfigured, uploadImageBuffer } = require('../utils/cloudinary')
const router = express.Router()

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return done(new Error('Produce image must be a JPEG, PNG or WebP image'))
    }
    done(null, true)
  },
})

router.get('/', optionalAuthenticate, controller.list)
router.get('/categories', optionalAuthenticate, controller.categories)
router.get('/admin', authenticate, authorize('ADMIN'), controller.adminList)
router.post('/image-upload', authenticate, authorize('ADMIN'), imageUpload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a JPEG, PNG or WebP image' })
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({ message: 'Produce image uploads are not configured on the server' })
    }
    const uploaded = await uploadImageBuffer(req.file.buffer, {
      folder: 'dkut-farm/produce',
      resource_type: 'image',
      transformation: [{ width: 900, height: 700, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
    })
    res.status(201).json({ imageUrl: uploaded.secure_url, imagePublicId: uploaded.public_id })
  } catch (error) { next(error) }
})
router.post('/', authenticate, authorize('ADMIN'), controller.create)
router.patch('/:id/publish', authenticate, authorize('ADMIN'), controller.publish)
router.patch('/:id', authenticate, authorize('ADMIN'), controller.update)
router.delete('/:id', authenticate, authorize('ADMIN'), controller.remove)
module.exports = router
