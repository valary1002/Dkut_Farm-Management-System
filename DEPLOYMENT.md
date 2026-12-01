# DKUT Farm Management System Deployment

## Architecture

- Build the React application as static files and host the `build` directory.
- Run the Express API as a Node.js service.
- Use MongoDB Atlas or another hosted MongoDB replica set.

The frontend and API may be hosted separately. The API must allow the exact
frontend origin through `FRONTEND_ORIGIN`.

## Frontend

Set the API URL before building:

```powershell
$env:REACT_APP_API_URL="https://api.example.com/api"
npm ci
npm run build
```

Host `build` with SPA fallback enabled so routes such as `/app/dashboard`
serve `index.html`.

### Vercel

The repository includes `vercel.json` with the Create React App build and SPA
fallback settings. Create a Vercel project from the repository root and set:

```env
REACT_APP_API_URL=https://<render-service>.onrender.com/api
```

Deploy the frontend after the Render service is available so the API URL is
known.

## Backend

Install and start:

```powershell
cd backend
npm ci --omit=dev
node server.js
```

Required production variables:

```env
PORT=5000
NODE_ENV=production
FRONTEND_ORIGIN=https://app.example.com
JWT_SECRET=<unique-random-secret-at-least-32-characters>
JWT_EXPIRES_IN=30m
JWT_REMEMBER_EXPIRES_IN=7d
MONGODB_URI=mongodb+srv://...
MONGODB_DB=dkut_farm
MONGODB_TRANSACTIONS=true
```

Optional provider variables are listed in `backend/.env.example`. Keep all
secrets in the hosting provider's secret manager and never commit `.env`.
`FRONTEND_URL` must be the public Vercel origin used to construct password
reset links. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and
`EMAIL_FROM` are required for reset email delivery. A provider such as Brevo
can supply SMTP credentials; the account and credentials must be created by
the project owner.

The lightweight API health check does not query MongoDB:

```text
GET /api/health
```

It intentionally does not query MongoDB, so it only indicates that the API
process is responsive.

### Render

The repository includes `render.yaml` for the backend service. Create a Render
Blueprint from the repository, then set these secret values in the Render
dashboard:

```env
MONGODB_URI=mongodb+srv://<user>:<url-encoded-password>@<cluster>.mongodb.net/
FRONTEND_ORIGIN=https://<vercel-project>.vercel.app
```

Add the Render outbound IP ranges, or use the appropriate Atlas network access
policy for the service, and verify `/api/health` before deploying the
frontend.

## MongoDB

Create a restricted database user, enable network access for the API host,
and configure backups. The application initializes its existing Mongoose
indexes at startup. Do not delete the existing database during deployment.

Transactions must be enabled in production because order creation updates the
order, payment, and inventory records as one unit.

## M-Pesa payments

For Daraja sandbox testing, set `MPESA_ENV=sandbox` and configure
`MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`,
`MPESA_PASSKEY`, and `MPESA_CALLBACK_URL` in Render. The callback must be a
public HTTPS URL ending in `/api/payments/mpesa/callback`. Do not switch to
`MPESA_ENV=production` until Safaricom has enabled the production app. The API
derives the STK amount from the saved order and queries pending requests as a
fallback. Customers use the protected `POST /api/payments/mpesa/stkpush` and
`GET /api/payments/mpesa/status/:orderId` endpoints. The public
`GET /api/payments/config` exposes only the configured environment.

Profile photos require a Cloudinary account. Set
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` on
Render only. Uploads are restricted to JPEG, PNG, or WebP up to 5 MB; Cloudinary
creates a square optimized avatar and the database stores its URL and asset id.
Without these credentials the avatar upload API reports that uploads are
unavailable; other profile functions continue to work.

Password reset tokens are random, stored only as SHA-256 hashes, expire after
30 minutes, and may be used once. Resetting a password increments the user's
token version and invalidates their existing sessions.

Customer favorites are stored as produce references on the customer record.
Farm details and delivery fee are stored in the `farm_settings` collection
and can only be read or changed by an administrator. Feedback submissions are
stored in the `feedback` collection.

## Verification checklist

1. Build the frontend with the deployed API URL.
2. Start the backend with production environment variables.
3. Confirm `GET /api/health` returns `{"status":"ok"}`. This checks that the API process is responsive, not Atlas connectivity.
4. Verify login, customer isolation, admin authorization, order creation,
   inventory updates, and payment/delivery records.
5. Test M-Pesa callbacks with provider sandbox credentials. Create a pending
   order, send an STK push, approve it in the sandbox phone flow, and verify
   the protected status endpoint reports `paid` and the order reports
   `CONFIRMED`. Test a declined/cancelled prompt and retry the same order.
6. Configure SMTP and test forgot-password plus an expired/reused reset link.
7. Configure Cloudinary and test avatar upload/removal, then test favorites,
   preferences, administrator farm settings, and feedback access.
8. Confirm frontend deep links and browser refresh work on the hosting platform.

## New account and checkout routes

- `POST /api/auth/forgot-password` and `POST /api/auth/reset-password` are
  public, rate-limited endpoints. Configure SMTP before testing email delivery.
- `POST /api/payments/mpesa/stkpush` and
  `GET /api/payments/mpesa/status/:orderId` require the owning customer JWT.
  The STK request amount is always read from the saved order.
- `POST /api/payments/mpesa/callback` is the public Daraja callback route;
  configure it as the callback URL in the Daraja app.
- Vercel needs only the existing `REACT_APP_API_URL`; keep Daraja credentials
  on Render. Remove any obsolete `AT_USERNAME`, `AT_API_KEY`, and
  `AT_SENDER_ID` values from Render.
- `POST/DELETE /api/users/me/avatar`, profile preferences, feedback, and
  customer favorites require JWT. Farm settings require an administrator role.
