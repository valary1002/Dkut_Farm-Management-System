require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const compression = require('compression')

const authRoutes = require('./routes/authRoutes')
const userRoutes = require('./routes/userRoutes')
const produceRoutes = require('./routes/produceRoutes')
const inventoryRoutes = require('./routes/inventoryRoutes')
const jobRoutes = require('./routes/jobRoutes')
const applicationRoutes = require('./routes/applicationRoutes')
const notificationRoutes = require('./routes/notificationRoutes')
const orderRoutes = require('./routes/orderRoutes')
const paymentRoutes = require('./routes/paymentRoutes')
const deliveryRoutes = require('./routes/deliveryRoutes')
const reportRoutes = require('./routes/reportRoutes')
const cartRoutes = require('./routes/cartRoutes')
const cron = require('node-cron')
const { runOrderMaintenance } = require('./utils/orderMaintenance')
const { reconcilePendingPayments } = require('./controllers/paymentController')
const { notFound, errorHandler } = require('./middleware/errorMiddleware')
const { connectDatabase } = require('./config/database')
const { validateEnvironment } = require('./config/environment')
const { authenticate, authorize } = require('./middleware/authMiddleware')
const { isCloudinaryConfigured } = require('./utils/cloudinary')
const { runAutomaticShortlisting } = require('./utils/automaticShortlistingService')

const app = express()
app.set('trust proxy', 1) // trust the X-Forwarded-* headers when behind a reverse proxy (e.g. Vercel, Nginx)
const fixedAllowedOrigins = [
  "https://dkutfarmmanagement.vercel.app",
  "https://dkutfarmmanagement-git-main-vcc21.vercel.app",
  "http://localhost:3000",
  "http://localhost:5173",
];
const allowedOrigins = new Set([
  ...fixedAllowedOrigins,
  ...String(process.env.FRONTEND_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Not allowed by CORS: " + origin));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

app.use(helmet());
app.use(compression());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ status: "ok" });
});
app.get('/api/health/uploads', authenticate, authorize('ADMIN'), (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ success: true, configured: isCloudinaryConfigured() })
})
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint()
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
    const details = {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Math.round(durationMs),
    }
    if (durationMs >= 500) console.warn('Slow API request', details)
    else if (process.env.NODE_ENV !== 'production') console.info('API request', details)
  })
  next()
})
app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/produce', produceRoutes)
app.use('/api/inventory', inventoryRoutes)
app.use('/api/jobs', jobRoutes)
app.use('/api/applications', applicationRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/payments', paymentRoutes)
app.use('/api/deliveries', deliveryRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/cart', cartRoutes)

app.post('/api/jobs/run-order-maintenance', async (req, res) => {
  if (!process.env.ORDER_MAINTENANCE_SECRET || req.headers['x-maintenance-secret'] !== process.env.ORDER_MAINTENANCE_SECRET) {
    return res.status(401).json({ message: 'Unauthorized maintenance request' })
  }
  try {
    const result = await runOrderMaintenance()
    res.json({ message: 'Order maintenance completed', ...result })
  } catch (error) {
    console.error('Order maintenance endpoint failed:', error)
    res.status(500).json({ message: 'Order maintenance failed' })
  }
})

app.post('/api/jobs/run-automatic-shortlisting', async (req, res) => {
  if (!process.env.ORDER_MAINTENANCE_SECRET || req.headers['x-maintenance-secret'] !== process.env.ORDER_MAINTENANCE_SECRET) {
    return res.status(401).json({ message: 'Unauthorized automatic shortlisting request' })
  }
  try {
    res.json({ message: 'Automatic shortlisting run completed', ...(await runAutomaticShortlisting()) })
  } catch (error) {
    console.error('Automatic shortlisting run failed:', error?.name || 'Error')
    res.status(500).json({ message: 'Automatic shortlisting run failed' })
  }
})

app.use(notFound)
app.use(errorHandler)

const port = Number(process.env.PORT || 5000)

async function start() {
	validateEnvironment()
	if (!isCloudinaryConfigured()) console.warn('Cloudinary image uploads are not configured')
	await connectDatabase()
  cron.schedule('*/20 * * * *', () => {
    runOrderMaintenance().catch((error) => console.error('Scheduled order maintenance failed:', error?.name || 'Error'))
  })
  cron.schedule('*/5 * * * *', () => {
    reconcilePendingPayments().catch((error) => console.error('Scheduled payment reconciliation failed:', error?.name || 'Error'))
  })
  cron.schedule('*/15 * * * *', () => {
    runAutomaticShortlisting().catch((error) => console.error('Scheduled automatic shortlisting failed:', error?.name || 'Error'))
  })
  try { await runOrderMaintenance() } catch (error) { console.error('Initial order maintenance failed:', error?.name || 'Error') }
  try { await reconcilePendingPayments() } catch (error) { console.error('Initial M-Pesa reconciliation failed:', error?.name || 'Error') }
  try { await runAutomaticShortlisting() } catch (error) { console.error('Initial automatic shortlisting failed:', error?.name || 'Error') }
	app.listen(port, () => console.log(`DKUT Farm API listening on port ${port}`))
}

if (require.main === module) {
	start().catch((error) => {
		console.error('Unable to connect to MongoDB', error)
		process.exitCode = 1
	})
}

module.exports = app
