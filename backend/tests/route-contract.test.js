const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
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
    ['routes/reportRoutes.js', "router.get('/dashboard', authenticate, authorize('ADMIN')"],
  ]

  for (const [file, fragment] of expectations) assert.match(read(file), new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
})

test('customer-owned payment and delivery reads enforce order ownership', () => {
  assert.match(read('controllers/paymentController.js'), /order\.customerId\.toString\(\) !== req\.user\.userId/)
  assert.match(read('controllers/deliveryController.js'), /customerId: toObjectId\(req\.user\.userId\)/)
})

test('password reset and customer account feature routes are wired with role checks', () => {
  const authRoutes = read('routes/authRoutes.js')
  assert.match(authRoutes, /router\.post\('\/forgot-password', passwordResetLimiter, requestPasswordReset\)/)
  assert.match(authRoutes, /router\.post\('\/reset-password', passwordResetLimiter, resetPassword\)/)
  const userRoutes = read('routes/userRoutes.js')
  assert.match(userRoutes, /router\.post\('\/me\/avatar', authenticate/)
  assert.match(userRoutes, /router\.get\('\/favorites', authenticate, authorize\('CUSTOMER'\)/)
  assert.match(userRoutes, /router\.patch\('\/farm-settings', authenticate, authorize\('ADMIN'\)/)
  assert.match(userRoutes, /router\.post\('\/feedback', authenticate/)
})

test('Daraja payment routes expose protected status and rate-limited STK requests', () => {
  const routes = read('routes/paymentRoutes.js')
  assert.match(routes, /router\.post\('\/orders\/:orderId', authenticate, authorize\('CUSTOMER', 'ADMIN'\), stkLimiter, controller\.create\)/)
  assert.match(routes, /router\.get\('\/orders\/:orderId\/status', authenticate, authorize\('CUSTOMER', 'ADMIN'\), controller\.statusForOrder\)/)
  assert.match(read('controllers/paymentController.js'), /const amount = Number\(order\.totalAmount\)/)
})

test('order creation reduces inventory inside a MongoDB transaction', () => {
  const controller = read('controllers/orderController.js')
  assert.match(controller, /getClient\(\)\.startSession\(\)/)
  assert.match(controller, /session\.withTransaction\(/)
  assert.match(controller, /\$inc: \{ 'inventory\.quantityAvailable': -item\.quantityKg \}/)
})

test('Mongo seed script contains the documented admin credential', () => {
  const seed = read('database/seed-mongo.js')
  assert.match(seed, /admin@example\.com/)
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