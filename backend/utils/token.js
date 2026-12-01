const jwt = require('jsonwebtoken')

function createToken(user, rememberMe = false) {
  const userId = user.id || user._id?.toString()
  const expiresIn = rememberMe
    ? process.env.JWT_REMEMBER_EXPIRES_IN || '7d'
    : process.env.JWT_EXPIRES_IN || '30m'
  return jwt.sign(
    { userId, role: user.role, tokenVersion: Number(user.tokenVersion || 0) },
    process.env.JWT_SECRET,
    { expiresIn }
  )
}

module.exports = { createToken }
