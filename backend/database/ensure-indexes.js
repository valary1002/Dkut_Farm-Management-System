const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '../.env') })
const mongoose = require('mongoose')

const indexes = {
  orders: [
    { key: { customerId: 1, checkoutKey: 1 }, name: 'customer_checkout_key_unique', unique: true, partialFilterExpression: { checkoutKey: { $type: 'string' } } },
    { key: { customerId: 1, createdAt: -1 }, name: 'customer_created_desc' },
    { key: { createdAt: -1 }, name: 'created_desc' },
    { key: { status: 1, createdAt: -1 }, name: 'status_created_desc' },
    { key: { status: 1, updatedAt: 1 }, name: 'status_updated_asc' },
    { key: { paymentStatus: 1, status: 1 }, name: 'payment_status_status' },
    { key: { paymentStatus: 1, createdAt: -1 }, name: 'payment_status_created_desc' },
  ],
  produce: [
    { key: { status: 1, name: 1 }, name: 'status_name' },
    { key: { status: 1, category: 1, name: 1 }, name: 'status_category_name' },
  ],
  casual_jobs: [
    { key: { status: 1, startDate: 1, createdAt: -1 }, name: 'status_start_created' },
    { key: { createdAt: -1 }, name: 'created_desc' },
  ],
  job_applications: [
    { key: { customerId: 1, appliedAt: -1 }, name: 'customer_applied_desc' },
    { key: { jobId: 1, status: 1 }, name: 'job_status' },
    { key: { jobId: 1, automationVersion: 1, status: 1, score: -1, appliedAt: 1 }, name: 'job_auto_rank' },
    { key: { customerId: 1, attendanceStatus: 1 }, name: 'customer_attendance_history' },
    { key: { appliedAt: -1 }, name: 'applied_desc' },
  ],
  notifications: [
    { key: { userId: 1, type: 1, relatedApplicationId: 1 }, name: 'notification_application_unique_v4', unique: true, partialFilterExpression: { $or: [{ type: 'application_selected' }, { type: 'application_shortlisted' }, { type: 'application_waitlisted' }, { type: 'application_rejected' }], userId: { $exists: true }, relatedApplicationId: { $exists: true } } },
    { key: { userId: 1, relatedApplicationId: 1 }, name: 'notification_decision_unique_v1', unique: true, partialFilterExpression: { type: 'application_decision', userId: { $exists: true }, relatedApplicationId: { $exists: true } } },
    { key: { userId: 1, read: 1, createdAt: -1 }, name: 'user_read_created' },
  ],
  payments: [
    { key: { orderId: 1, createdAt: -1 }, name: 'order_created_desc' },
    { key: { providerReference: 1 }, name: 'provider_reference' },
    { key: { checkoutRequestId: 1 }, name: 'checkout_request_id', sparse: true },
    { key: { status: 1, requestedAt: 1 }, name: 'status_requested_at' },
  ],
  carts: [
    { key: { customerId: 1 }, name: 'customer_id' },
  ],
}

async function main() {
  const uri = String(process.env.MONGODB_URI || '').trim()
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri) || /<[^>]+>/.test(uri)) {
    throw new Error('Set a valid MONGODB_URI in backend/.env before running the index migration.')
  }
  await mongoose.connect(uri, {
    dbName: String(process.env.MONGODB_DB || 'dkut_farm').trim(),
    serverSelectionTimeoutMS: 10_000,
  })

  try {
    for (const [collectionName, collectionIndexes] of Object.entries(indexes)) {
      const collection = mongoose.connection.db.collection(collectionName)
      const created = await collection.createIndexes(collectionIndexes)
      if (collectionName === 'notifications') {
        const existing = await collection.indexes()
        if (existing.some((index) => index.name === 'notification_application_unique')) {
          await collection.dropIndex('notification_application_unique')
          console.log('notifications: removed the legacy unique index after creating its partial replacement')
        }
        if (existing.some((index) => index.name === 'notification_application_unique_v2')) {
          await collection.dropIndex('notification_application_unique_v2')
          console.log('notifications: removed the previous selection-only unique index after creating its replacement')
        }
        if (existing.some((index) => index.name === 'notification_application_unique_v3')) {
          await collection.dropIndex('notification_application_unique_v3')
          console.log('notifications: removed the previous decision-notification index after creating its replacement')
        }
      }
      console.log(`${collectionName}: ensured ${created.length} index(es)`)
    }
  } finally {
    await mongoose.disconnect()
  }
}

main().catch((error) => {
  console.error('Index migration failed:', error)
  process.exitCode = 1
})
