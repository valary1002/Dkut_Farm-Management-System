const jwt = require('jsonwebtoken')
const { getDatabase } = require('../config/database')
const { toObjectId } = require('../utils/mongo')

async function authenticate(req, res, next) {
  const header = req.headers.authorization
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) return res.status(401).json({ success: false, message: 'Authentication required' })

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET)
    const user = await getDatabase().collection('users').findOne(
      { _id: toObjectId(req.user.userId) },
      { projection: { tokenVersion: 1, status: 1 } }
    )
    const tokenVersion = Number.isInteger(req.user.tokenVersion) ? req.user.tokenVersion : 0
    if (!user || user.status === 'DISABLED' || Number(user.tokenVersion || 0) !== tokenVersion) {
      return res.status(401).json({ success: false, message: 'Your session is no longer valid. Please sign in again.' })
    }
    next()
  } catch (error) {
    if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' })
    }
    return next(error)
  }
}

async function optionalAuthenticate(req, res, next) {
  const header = req.headers.authorization
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return next()
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET)
    const { getDatabase } = require('../config/database')
    const user = await getDatabase().collection('users').findOne(
      { _id: toObjectId(req.user.userId) },
      { projection: { tokenVersion: 1, status: 1 } }
    )
    const tokenVersion = Number.isInteger(req.user.tokenVersion) ? req.user.tokenVersion : 0
    if (!user || user.status === 'DISABLED' || Number(user.tokenVersion || 0) !== tokenVersion) {
      return res.status(401).json({ success: false, message: 'Your session is no longer valid. Please sign in again.' })
    }
  } catch (error) {
    if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' })
    }
    return next(error)
  }
  next()
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Insufficient permissions' })
    }
    next()
  }
}

module.exports = { authenticate, optionalAuthenticate, authorize }
