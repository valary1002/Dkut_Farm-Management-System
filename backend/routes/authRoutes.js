const express = require('express')
const { register, login, me, requestPasswordReset, resetPassword } = require('../controllers/authController')
const { authenticate } = require('../middleware/authMiddleware')
const { rateLimit } = require('express-rate-limit')

const router = express.Router()
const passwordResetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false })
router.post('/register', register)
router.post('/login', login)
router.post('/forgot-password', passwordResetLimiter, requestPasswordReset)
router.post('/reset-password', passwordResetLimiter, resetPassword)
router.get('/me', authenticate, me)
module.exports = router
