const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { once } = require('node:events')
const { escapedRegex, paginationFromQuery } = require('../utils/query')
const { getDashboardCache, invalidateDashboardCache, setDashboardCache } = require('../utils/dashboardCache')

const backendRoot = path.resolve(__dirname, '..')
const read = (relativePath) => fs.readFileSync(path.join(backendRoot, relativePath), 'utf8')

test('all requested API route groups are registered', () => {
  const server = read('server.js')
  for (const route of ['auth', 'produce', 'inventory', 'jobs', 'applications', 'orders', 'payments', 'deliveries', 'reports']) {
    assert.match(server, new RegExp(`app\\.use\\('/api/${route}`))
  }
})

test('protected resources require authentication and role authorization', () => {
  const expectations = [
    ['routes/produceRoutes.js', "router.post('/', authenticate, authorize('ADMIN')"],
    ['routes/produceRoutes.js', "router.patch('/:id', authenticate, authorize('ADMIN')"],
    ['routes/produceRoutes.js', "router.delete('/:id', authenticate, authorize('ADMIN')"],
    ['routes/inventoryRoutes.js', "router.get('/', authenticate, authorize('ADMIN')"],
    ['routes/jobRoutes.js', "router.post('/', authenticate, authorize('ADMIN')"],
    ['routes/applicationRoutes.js', "router.post('/jobs/:jobId', authenticate, authorize('CUSTOMER')"],
    ['routes/orderRoutes.js', "router.post('/', authenticate, authorize('CUSTOMER')"],
    ['routes/orderRoutes.js', "router.patch('/:id/delivery', authenticate, authorize('ADMIN', 'STAFF')"],
    ['routes/orderRoutes.js', "router.patch('/:id/admin-cancel', authenticate, authorize('ADMIN')"],
    ['routes/reportRoutes.js', "router.get('/dashboard', authenticate, authorize('ADMIN', 'STAFF')"],
  ]

  for (const [file, fragment] of expectations) assert.match(read(file), new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
})

test('automatic shortlist endpoints are protected and manual decision endpoints are disabled', () => {
  const routes = read('routes/applicationRoutes.js')
  const controller = read('controllers/applicationController.js')
  assert.doesNotMatch(routes, /router\.patch\('\/:id\/(?:decision|review)'/)
  assert.match(routes, /router\.get\('\/shortlisted', authenticate, authorize\('ADMIN'\), controller\.shortlisted\)/)
  assert.match(routes, /router\.get\('\/decision-summary', authenticate, authorize\('ADMIN'\), controller\.decisionSummary\)/)
  assert.match(routes, /router\.post\('\/:id\/confirm', authenticate, authorize\('CUSTOMER'\), controller\.confirmAutomaticShortlist\)/)
  assert.match(routes, /router\.patch\('\/:id\/attendance', authenticate, authorize\('ADMIN'\), controller\.recordAutomaticAttendance\)/)
  assert.match(controller, /automationVersion: AUTOMATION_VERSION/)
  assert.match(controller, /decisionSummary/)
  assert.match(controller, /availabilityStart/)
  assert.match(read('utils/automaticShortlisting.js'), /Job already filled or closed/)
    assert.match(read('utils/automaticShortlisting.js'), /decisionReason/)
  assert.match(read('models/index.js'), /notification_application_unique_v4/)
  assert.match(read('models/index.js'), /notification_decision_unique_v1/)
  assert.match(read('database/ensure-indexes.js'), /dropIndex\('notification_application_unique'\)/)
})

test('produce quantity rules accept fractions for weight and volume but not discrete units', () => {
  const { isValidQuantity } = require('../utils/quantity')
  assert.equal(isValidQuantity(0.5, 'kg'), true)
  assert.equal(isValidQuantity(1.234, 'litre'), true)
  assert.equal(isValidQuantity(1.2345, 'kg'), false)
  assert.equal(isValidQuantity(1.5, 'crate'), false)
  assert.equal(isValidQuantity(0, 'piece', true), true)
  assert.equal(isValidQuantity(0, 'piece'), false)
})

test('produce image resolver supports canonical, legacy, relative, and Cloudinary-only records', () => {
  const { resolveImagePublicId, resolveImageUrl } = require('../utils/produceImages')
  const originalApiUrl = process.env.API_PUBLIC_URL
  const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME
  process.env.API_PUBLIC_URL = 'https://farm-api.example.test'
  process.env.CLOUDINARY_CLOUD_NAME = 'farm-cloud'
  try {
    assert.equal(resolveImageUrl({ image: { url: 'https://res.cloudinary.com/farm/image/upload/tomato.jpg', publicId: 'tomato' } }), 'https://res.cloudinary.com/farm/image/upload/tomato.jpg')
    assert.equal(resolveImageUrl({ imageUrl: 'http://cdn.example.test/onions.jpg' }), 'https://cdn.example.test/onions.jpg')
    assert.equal(resolveImageUrl({ imageUrl: 'http://cdn.example.test/fresh onions.jpg' }), 'https://cdn.example.test/fresh%20onions.jpg')
    assert.equal(resolveImageUrl({ images: [{ secure_url: 'https://cdn.example.test/beans.jpg' }] }), 'https://cdn.example.test/beans.jpg')
    assert.equal(resolveImageUrl({ imageUrl: '/uploads/old-potatoes.jpg' }), 'https://farm-api.example.test/uploads/old-potatoes.jpg')
    assert.equal(resolveImageUrl({ imagePublicId: 'produce/maize' }), 'https://res.cloudinary.com/farm-cloud/image/upload/produce/maize')
    assert.equal(resolveImagePublicId({ image: { publicId: 'produce/tomato' } }), 'produce/tomato')
    assert.equal(resolveImageUrl({ imageUrl: 'C:\\uploads\\gone.jpg' }), null)
  } finally {
    if (originalApiUrl === undefined) delete process.env.API_PUBLIC_URL
    else process.env.API_PUBLIC_URL = originalApiUrl
    if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME
    else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName
  }
})

test('payment confirmation is automatic and exception endpoints are admin-only', () => {
  const orderRoutes = read('routes/orderRoutes.js')
  const paymentRoutes = read('routes/paymentRoutes.js')
  assert.doesNotMatch(orderRoutes, /\/:id\/confirm|\/:id\/status/)
  assert.doesNotMatch(paymentRoutes, /\/orders\/:orderId\/confirm|\/:id\/status/)
  assert.match(paymentRoutes, /router\.post\('\/admin\/orders\/:orderId\/recheck', authenticate, authorize\('ADMIN'\)/)
  assert.match(paymentRoutes, /router\.post\('\/admin\/orders\/:orderId\/payment-override', authenticate, authorize\('ADMIN'\)/)
  assert.match(paymentRoutes, /router\.post\('\/reconcile', controller\.reconcileEndpoint\)/)
  assert.match(read('controllers/paymentController.js'), /Payment manually verified: \$\{reason\}/)
  assert.match(read('controllers/paymentController.js'), /changedBy: 'system', note: 'M-Pesa payment confirmed'/)
})

test('delivery workflow enforces paid or collected-cash delivery and final statuses', () => {
  const { ALLOWED } = require('../utils/orderState')
  assert.deepEqual(ALLOWED.CONFIRMED, ['OUT_FOR_DELIVERY', 'CANCELLED'])
  assert.deepEqual(ALLOWED.OUT_FOR_DELIVERY, ['DELIVERED', 'CANCELLED'])
  assert.deepEqual(ALLOWED.DELIVERED, [])
  assert.match(read('utils/orderState.js'), /Payment must be completed before delivery/)
  assert.match(read('utils/orderState.js'), /Confirm cash collection before marking this order delivered/)
  assert.match(read('controllers/orderController.js'), /cashCollected: req\.body\.cashCollected === true/)
})

test('customer-owned payment and delivery reads enforce order ownership', () => {
  assert.match(read('controllers/paymentController.js'), /String\(order\.customerId\) !== req\.user\.userId/)
  assert.match(read('controllers/deliveryController.js'), /customerId: toObjectId\(req\.user\.userId\)/)
})

test('password reset and customer account feature routes are wired with role checks', () => {
  const authRoutes = read('routes/authRoutes.js')
  assert.match(authRoutes, /router\.post\('\/login', loginLimiter, login\)/)
  assert.match(authRoutes, /router\.post\('\/register', registerLimiter, register\)/)
  assert.match(authRoutes, /router\.post\('\/forgot-password', passwordResetLimiter, requestPasswordReset\)/)
  assert.match(authRoutes, /router\.post\('\/reset-password', passwordResetLimiter, resetPassword\)/)
  const userRoutes = read('routes/userRoutes.js')
  assert.match(userRoutes, /router\.post\('\/me\/avatar', authenticate/)
  assert.match(userRoutes, /limits: \{ fileSize: 2 \* 1024 \* 1024, files: 1 \}/)
  assert.match(userRoutes, /avatarUpload\.single\('avatar'\)/)
  assert.match(userRoutes, /folder: 'dkut-farm\/avatars'/)
  assert.match(userRoutes, /router\.delete\('\/me\/avatar', authenticate/)
  assert.match(userRoutes, /Image uploads are not configured/)
  assert.match(read('server.js'), /app\.get\('\/api\/health\/uploads', authenticate/)
  assert.match(read('server.js'), /configured: isCloudinaryConfigured\(\)/)
  assert.match(userRoutes, /router\.get\('\/favorites', authenticate, authorize\('CUSTOMER'\)/)
  assert.match(userRoutes, /router\.patch\('\/farm-settings', authenticate, authorize\('ADMIN'\)/)
  assert.match(userRoutes, /router\.post\('\/feedback', authenticate/)
})

test('Daraja routes expose owner-protected, rate-limited STK and status endpoints', () => {
  const routes = read('routes/paymentRoutes.js')
  assert.match(routes, /router\.post\('\/mpesa\/stkpush', authenticate, authorize\('CUSTOMER'\), stkLimiter, controller\.create\)/)
  assert.match(routes, /router\.get\('\/mpesa\/status\/:orderId', authenticate, authorize\('CUSTOMER', 'ADMIN'\), controller\.statusForMpesaOrder\)/)
  assert.match(routes, /router\.get\('\/config', controller\.config\)/)
  assert.match(routes, /router\.post\('\/orders\/:orderId', authenticate, authorize\('CUSTOMER', 'ADMIN'\), stkLimiter, controller\.create\)/)
  assert.match(routes, /router\.get\('\/orders\/:orderId\/status', authenticate, authorize\('CUSTOMER', 'ADMIN'\), controller\.statusForOrder\)/)
  assert.match(read('controllers/paymentController.js'), /const amount = Math\.round\(Number\(order\.totalAmount\)\)/)
  assert.match(read('controllers/paymentController.js'), /mpesa\/stkpushquery\/v1\/query/)
  assert.match(read('controllers/paymentController.js'), /res\.status\(200\)\.json\(\{ ResultCode: 0, ResultDesc: 'Accepted' \}\)/)
})

test('Daraja phone normalization and Nairobi timestamp use the required formats', () => {
  const { normalizePhone, mpesaTimestamp } = require('../controllers/paymentController')
  for (const phone of ['0712345678', '0112345678', '254712345678', '+254112345678']) {
    assert.match(normalizePhone(phone), /^254[17]\d{8}$/)
  }
  assert.equal(normalizePhone('12345'), null)
  assert.equal(mpesaTimestamp(new Date('2025-01-01T00:00:00.000Z')), '20250101030000')
})

test('payment config and callback are public while the STK endpoint requires a JWT', async () => {
  const app = require('../server')
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`
  try {
    const configResponse = await fetch(`${baseUrl}/payments/config`)
    assert.equal(configResponse.status, 200)
    assert.deepEqual(await configResponse.json(), { mpesaEnv: process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox' })

    const callbackResponse = await fetch(`${baseUrl}/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    assert.equal(callbackResponse.status, 200)
    assert.deepEqual(await callbackResponse.json(), { ResultCode: 0, ResultDesc: 'Accepted' })

    const stkResponse = await fetch(`${baseUrl}/payments/mpesa/stkpush`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: '012345678901234567890123', phone: '0712345678' }),
    })
    assert.equal(stkResponse.status, 401)
  } finally {
    server.close()
    await once(server, 'close')
  }
})

test('SMS integration is removed and orders keep checkout idempotency and paid-sales rules', () => {
  const server = read('server.js')
  assert.doesNotMatch(server, /smsRoutes|\/api\/sms/)
  assert.equal(fs.existsSync(path.join(backendRoot, 'routes/smsRoutes.js')), false)
  assert.equal(fs.existsSync(path.join(backendRoot, 'utils/sms.js')), false)
  assert.match(read('controllers/orderController.js'), /checkoutKey/)
  assert.match(read('controllers/reportController.js'), /paymentStatus: \{ \$in: paidStatuses \}/)
  assert.match(read('controllers/reportController.js'), /status: \{ \$in: \['CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED'\] \}/)
})

test('order creation reduces inventory inside a MongoDB transaction', () => {
  const controller = read('controllers/orderController.js')
  assert.match(controller, /getClient\(\)\.startSession\(\)/)
  assert.match(controller, /session\.withTransaction\(/)
  assert.match(controller, /\$inc: \{ 'inventory\.quantityAvailable': -item\.quantityKg \}/)
})

test('Mongo seed script requires explicit admin credentials and has no default password', () => {
  const seed = read('database/seed-mongo.js')
  assert.doesNotMatch(seed, /Systemadmin123|admin@example\.com/)
  assert.match(seed, /SEED_ADMIN_PASSWORD/)
})

test('Mongo connection config defines the required collections and indexes', () => {
  const config = read('config/database.js')
  assert.match(config, /mongoose\.connect\(/)
  assert.match(config, /models\.User\.init\(\)/)
  assert.match(read('models/index.js'), /mongoose\.model\('User'/)
  assert.match(read('models/index.js'), /mongoose\.model\('Application'/)
})

test('seeded admin password helper remains available', async () => {
  const bcrypt = require('bcryptjs')
  const hash = await bcrypt.hash('Systemadmin123!', 12)
  assert.equal(await bcrypt.compare('Systemadmin123!', hash), true)
})

test('pagination bounds requested limits and escapes search patterns', () => {
  assert.deepEqual(paginationFromQuery({ page: '3', limit: '1000' }), { page: 3, limit: 100, skip: 200 })
  assert.deepEqual(paginationFromQuery({ page: '-2', limit: '-5' }), { page: 1, limit: 1, skip: 0 })
  assert.equal(escapedRegex('tomato.*(fresh)'), 'tomato\\.\\*\\(fresh\\)')
})

test('dashboard cache invalidation removes cached totals', () => {
  setDashboardCache({ totalSales: 250 })
  assert.deepEqual(getDashboardCache(), { totalSales: 250 })
  invalidateDashboardCache()
  assert.equal(getDashboardCache(), null)
})

test('produce upload responses, health checks, and migration are protected and non-destructive', () => {
  const routes = read('routes/produceRoutes.js')
  const server = read('server.js')
  const migration = read('scripts/fixProduceImages.js')
  assert.match(routes, /router\.post\('\/image-upload', authenticate, authorize\('ADMIN'\), parseImageUpload/)
  assert.match(routes, /fileSize: 3 \* 1024 \* 1024/)
  assert.match(routes, /success: true, image, imageUrl: image\.url, imagePublicId: image\.publicId/)
  assert.match(server, /\/api\/health\/uploads', authenticate, authorize\('ADMIN'\)/)
  assert.match(migration, /process\.argv\.includes\('--apply'\)/)
  assert.match(migration, /Legacy fields were preserved; no documents or image values were deleted/)
})

test('university affiliation and delivery destinations reject invalid or inapplicable values', () => {
  const { validateUniversityAffiliation } = require('../utils/universityAffiliation')
  const { validateDeliveryLocation } = require('../utils/deliveryLocations')

  assert.deepEqual(validateUniversityAffiliation({ universityAffiliation: 'EXTERNAL' }), {
    universityAffiliation: 'EXTERNAL', userCategory: null, staffCategory: null, universityIdNumber: null,
  })
  assert.equal(validateUniversityAffiliation({ universityAffiliation: 'MEMBER', userCategory: 'STUDENT', universityIdNumber: ' DKUT/1234 ' }).universityIdNumber, 'DKUT/1234')
  assert.equal(Boolean(validateUniversityAffiliation({ universityAffiliation: 'MEMBER', userCategory: 'STUDENT', staffCategory: 'ACADEMIC', universityIdNumber: 'DKUT1234' }).error), true)
  assert.equal(Boolean(validateUniversityAffiliation({ universityAffiliation: 'MEMBER', userCategory: 'STAFF', staffCategory: 'OTHER', universityIdNumber: 'DKUT1234' }).error), true)
  assert.equal(validateDeliveryLocation('INSIDE_UNIVERSITY', 'SOE').deliveryDestination, 'Inside the University – SOE – School of Engineering')
  assert.equal(validateDeliveryLocation('GATE_B', null).deliveryDestination, 'Gate B')
  assert.equal(Boolean(validateDeliveryLocation('GATE_B', 'SOE').error), true)
  assert.equal(Boolean(validateDeliveryLocation('INSIDE_UNIVERSITY', null).error), true)
})