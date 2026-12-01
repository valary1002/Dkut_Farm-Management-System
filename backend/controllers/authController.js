const { getDatabase } = require('../config/database')
const { User } = require('../models')
const { hashPassword, comparePassword } = require('../utils/password')
const { createToken } = require('../utils/token')
const { toObjectId, withId } = require('../utils/mongo')
const crypto = require('crypto')
const { createMailTransport } = require('../utils/email')

const loginAttempts = new Map()
const MAX_LOGIN_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000

function normalizedEmail(email) {
  return String(email || '').trim().toLowerCase()
}

function validPhone(phone) {
  return /^\+?[0-9]{10,15}$/.test(String(phone || '').replace(/[\s-]/g, ''))
}

async function register(req, res, next) {
  try {
    const { fullName, email, phone, password, termsAccepted } = req.body
    const normalized = normalizedEmail(email)
    if (!String(fullName || '').trim() || !normalized || !phone || !password || termsAccepted !== true) {
      return res.status(400).json({ message: 'Full name, email, phone, password and accepted terms are required' })
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return res.status(400).json({ message: 'A valid email address is required' })
    if (!validPhone(phone)) return res.status(400).json({ message: 'A valid phone number is required' })
    if (String(password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' })
    const passwordHash = await hashPassword(password)
    const user = await User.create({ fullName: fullName.trim(), email: normalized, phone: String(phone).trim(), passwordHash, role: 'CUSTOMER', status: 'ACTIVE' })
    const safeUser = { id: user._id.toString(), fullName: user.fullName, email: user.email, phone: user.phone, role: user.role }
    res.status(201).json({ user: safeUser, token: createToken({ ...safeUser, role: 'CUSTOMER' }) })
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Email is already registered' })
    next(error)
  }
}

async function login(req, res, next) {
  const startedAt = process.hrtime.bigint()
  try {
    const { email, password, rememberMe = false } = req.body
    const normalized = normalizedEmail(email)
    const attemptKey = normalized
    const attempt = loginAttempts.get(attemptKey)
    if (attempt && attempt.lockedUntil > Date.now()) {
      return res.status(429).json({ message: 'Too many failed login attempts. Try again later.' })
    }
    const user = await User.findOne({ email: normalized, status: 'ACTIVE' })
      .select('_id fullName email phone role status tokenVersion avatarUrl deliveryAddress preferences createdAt updatedAt +passwordHash')
      .lean()
    if (!user || !(await comparePassword(password, user.passwordHash))) {
      const failures = attempt
        ? (attempt.lockedUntil > 0 && attempt.lockedUntil <= Date.now() ? 1 : attempt.failures + 1)
        : 1
      loginAttempts.set(attemptKey, {
        failures,
        lockedUntil: failures >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0,
      })
      return res.status(failures >= MAX_LOGIN_ATTEMPTS ? 429 : 401).json({
        message: failures >= MAX_LOGIN_ATTEMPTS
          ? 'Too many failed login attempts. Try again later.'
          : 'Invalid email or password',
      })
    }
    loginAttempts.delete(attemptKey)
    const safeUser = withId({ ...user, passwordHash: undefined })
    delete safeUser.passwordHash
    delete safeUser.tokenVersion
    res.json({ user: safeUser, token: createToken(user, rememberMe === true) })
  } catch (error) { next(error) }
  finally {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
    if (durationMs >= 500) console.warn('Slow login operation', { durationMs: Math.round(durationMs) })
  }
}

async function me(req, res, next) {
  try {
    const userId = toObjectId(req.user.userId)
    const user = userId && await getDatabase().collection('users').findOne({ _id: userId }, { projection: { passwordHash: 0, tokenVersion: 0, passwordResetTokenHash: 0, passwordResetExpiresAt: 0, avatarPublicId: 0 } })
    if (!user) return res.status(404).json({ message: 'User not found' })
    res.json(withId(user))
  } catch (error) { next(error) }
}

async function requestPasswordReset(req, res, next) {
  try {
    const email = normalizedEmail(req.body.email)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Enter a valid email address' })
    }
    const db = getDatabase()
    const user = await db.collection('users').findOne({ email, status: 'ACTIVE' }, { projection: { _id: 1, email: 1, fullName: 1 } })
    if (user) {
      const token = crypto.randomBytes(32).toString('hex')
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000)
      await db.collection('users').updateOne(
        { _id: user._id },
        { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt } }
      )
      const frontendUrl = String(process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || '').replace(/\/+$/, '')
      const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(token)}`
      await createMailTransport().sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: user.email,
        subject: 'Reset your DKUT Farm account password',
        text: `Hello ${user.fullName},\n\nUse this link within 30 minutes to reset your password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        html: `<p>Hello ${String(user.fullName).replace(/[&<>"]/g, '')},</p><p><a href="${resetUrl}">Reset your password</a>. This link expires in 30 minutes.</p><p>If you did not request this, ignore this email.</p>`,
      })
    }
    res.json({ message: 'If an active account matches that email, a password reset link has been sent.' })
  } catch (error) { next(error) }
}

async function resetPassword(req, res, next) {
  try {
    const { token, newPassword } = req.body
    if (typeof token !== 'string' || token.length < 32 || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ message: 'A valid reset token and password of at least 8 characters are required' })
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const db = getDatabase()
    const user = await db.collection('users').findOneAndUpdate(
      { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() }, status: 'ACTIVE' },
      {
        $set: { passwordHash: await hashPassword(newPassword), updatedAt: new Date() },
        $inc: { tokenVersion: 1 },
        $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '' },
      },
      { returnDocument: 'after', includeResultMetadata: false }
    )
    if (!user) return res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' })
    res.json({ message: 'Password reset successfully. Please sign in with your new password.' })
  } catch (error) { next(error) }
}

module.exports = { register, login, me, requestPasswordReset, resetPassword }
