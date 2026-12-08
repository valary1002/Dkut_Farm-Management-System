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

function parseImageUpload(req, res, next) {
  imageUpload.single('image')(req, res, (error) => {
    if (!error) return next()
    const tooLarge = error.code === 'LIMIT_FILE_SIZE'
    const invalidFile = tooLarge || ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code) || /image must be a JPEG, PNG or WebP/i.test(error.message || '')
    const status = tooLarge ? 413 : invalidFile ? 400 : 500
    const message = tooLarge
      ? 'Produce image must be 3 MB or smaller'
      : error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FILE_COUNT'
        ? 'Upload one image using the image field'
        : invalidFile
          ? error.message
          : 'Image upload failed. Please retry.'
    res.status(status).json({ success: false, message })
  })
}

router.get('/', optionalAuthenticate, controller.list)
router.get('/categories', optionalAuthenticate, controller.categories)
router.get('/admin', authenticate, authorize('ADMIN'), controller.adminList)
router.post('/image-upload', authenticate, authorize('ADMIN'), parseImageUpload, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose a JPEG, PNG or WebP image' })
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({ success: false, message: 'Produce image uploads are not configured on the server' })
    }
    const uploaded = await uploadImageBuffer(req.file.buffer, {
      folder: 'dkut-farm/produce',
      resource_type: 'image',
      type: 'upload',
      access_mode: 'public',
      transformation: [{ width: 1200, height: 900, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
    })
    const image = { url: uploaded?.secure_url || null, publicId: uploaded?.public_id || null }
    if (!image.url || !image.publicId) return res.status(502).json({ success: false, message: 'Image storage returned an incomplete response. Please retry.' })
    res.status(201).json({ success: true, image, imageUrl: image.url, imagePublicId: image.publicId })
  } catch (error) {
    console.error('Cloudinary produce image upload failed:', error?.name || 'Error')
    res.status(500).json({ success: false, message: 'Image upload failed. Please retry.' })
  }
})
router.post('/', authenticate, authorize('ADMIN'), controller.create)
router.patch('/:id/publish', authenticate, authorize('ADMIN'), controller.publish)
router.patch('/:id', authenticate, authorize('ADMIN'), controller.update)
router.delete('/:id', authenticate, authorize('ADMIN'), controller.remove)
module.exports = router
