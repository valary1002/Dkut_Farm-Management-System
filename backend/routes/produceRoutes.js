const express = require('express')
const controller = require('../controllers/produceController')
const { authenticate, optionalAuthenticate, authorize } = require('../middleware/authMiddleware')
const multer = require('multer')
const cloudinary = require('cloudinary').v2
const router = express.Router()

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return done(new Error('Produce image must be a JPEG, PNG or WebP image'))
    }
    done(null, true)
  },
})

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

router.get('/', optionalAuthenticate, controller.list)
router.post('/image-upload', authenticate, authorize('ADMIN'), imageUpload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a JPEG, PNG or WebP image' })
    if (![process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET].every(Boolean)) {
      return res.status(503).json({ message: 'Produce image uploads are not configured on the server' })
    }
    const uploaded = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'dkut-farm/produce', resource_type: 'image', transformation: [{ width: 900, height: 700, crop: 'limit', quality: 'auto', fetch_format: 'auto' }] },
        (error, result) => error ? reject(error) : resolve(result)
      )
      stream.end(req.file.buffer)
    })
    res.status(201).json({ imageUrl: uploaded.secure_url })
  } catch (error) { next(error) }
})
router.post('/', authenticate, authorize('ADMIN'), controller.create)
router.patch('/:id', authenticate, authorize('ADMIN'), controller.update)
router.delete('/:id', authenticate, authorize('ADMIN'), controller.remove)
module.exports = router
