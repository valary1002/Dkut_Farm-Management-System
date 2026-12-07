const express = require('express')
const controller = require('../controllers/notificationController')
const { authenticate, authorize } = require('../middleware/authMiddleware')
const router = express.Router()

router.use(authenticate, authorize('CUSTOMER'))
router.get('/', controller.list)
router.get('/unread-count', controller.unreadCount)
router.patch('/read-all', controller.markAllRead)
router.patch('/:id/read', controller.markRead)

module.exports = router
