# FresHora Backend API

Backend-only Smart Grocery Marketplace & Delivery System for **FresHora**. No frontend code is included in this repository.

## Stack

Node.js, Express.js, TypeScript, MongoDB/Mongoose, Better Auth (email/password + Google, sessions), Zod, Google Gemini, SSLCommerz, Cloudinary, helmet, express-rate-limit, Vitest. Stripe remains available as an optional secondary payment provider; SSLCommerz is the required provider.

## Quick start

```bash
npm install
cp .env.example .env
# fill in required values in .env
npm run dev
```

Required environment variables: `DATABASE_URL`, `JWT_ACCESS_SECRET` (16+ chars). `BETTER_AUTH_SECRET` is recommended; when omitted it falls back to `JWT_ACCESS_SECRET`. Set `SERVER_URL` to the public backend origin so Better Auth callbacks and payment IPNs point to the API. For full functionality also configure `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, Cloudinary keys, `SSLCOMMERZ_STORE_ID`/`SSLCOMMERZ_STORE_PASSWORD`, and `GEMINI_API_KEY`. See `.env.example`. The real `.env` file is gitignored and is never modified by setup scripts.

## Scripts

- `npm run dev` — development server with tsx/nodemon
- `npm run build` — TypeScript production build into `dist/`
- `npm start` — run compiled production server
- `npm run type-check` — TypeScript type checking only
- `npm test` — Vitest suite

## Architecture

```
src/
  config/        env, mongoose connection, Better Auth
  constants/     roles, order/payment statuses
  controllers/   HTTP adapters
  errors/        AppError
  interfaces/    domain interfaces (User, Store, Category, Product, Cart, Order, Payment, Transaction)
  middlewares/   auth/RBAC, validation, upload, error handling
  models/        Mongoose schemas
  routes/        Express routers
  services/      business logic and integrations
  types/         ambient types
  utils/         responses, jwt, pagination, payments, Cloudinary, transactions
  validations/   Zod request schemas
  modules/item/  preserved legacy item module
```

## Authentication

Two compatible flows are available:

1. **Better Auth native endpoints** mounted at `/api/v1/auth/better`:
   - `POST /sign-up/email`
   - `POST /sign-in/email`
   - `POST /sign-in/social` (`provider: "google"`)
   - `GET /get-session`
   - `POST /sign-out`
2. **FresHora compatibility endpoints** under `/api/v1/auth` (`register`, `login`, `google`, `refresh`, `logout`). These are backed by Better Auth for new accounts and also return a JWT access token for existing clients. Registration/login set the Better Auth session cookie as well.

Protected routes accept either a Better Auth session cookie or `Authorization: Bearer <accessToken>`. Roles are `customer`, `store_manager`, and `admin`. Manager access is scoped to assigned stores.

## API endpoints

Base URL: `/api/v1`. Full request/response details are in [API.md](./API.md).

### Public

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/` | API information |
| GET | `/health` | Health check |
| POST | `/auth/register` | Customer registration (Better Auth backed) |
| POST | `/auth/login` | Email/password login |
| POST | `/auth/google` | Google sign-in (Better Auth when configured) |
| POST | `/auth/refresh` | Refresh legacy JWT access token |
| GET | `/stores` | List/search stores |
| GET | `/stores/:storeId` | Store details |
| GET | `/categories` | List categories |
| GET | `/categories/:categoryId` | Category details |
| GET | `/products` | Search/filter/sort/paginate products |
| GET | `/products/:productId` | Product details |
| POST | `/payments/stripe/webhook` | Optional Stripe webhook (signature verified) |
| POST | `/payments/sslcommerz/ipn` | SSLCommerz IPN (signature + validation API checked) |
| ALL | `/payments/success[/:orderId]` | Payment success callback |
| ALL | `/payments/fail[/:orderId]` | Payment fail callback |
| ALL | `/payments/cancel[/:orderId]` | Payment cancel callback |

### Authenticated

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/auth/me` | any active user | Profile |
| PATCH | `/auth/me` | any active user | Update profile |
| POST | `/auth/logout` | any active user | End Better Auth session |
| POST | `/auth/me/addresses` | any active user | Add delivery address |
| PATCH | `/auth/me/addresses/:addressId` | any active user | Update address |
| DELETE | `/auth/me/addresses/:addressId` | any active user | Delete address |
| GET | `/orders/cart` | any active user | Get cart and totals |
| DELETE | `/orders/cart` | any active user | Clear cart |
| POST | `/orders/cart/items` | any active user | Add to cart |
| PATCH | `/orders/cart/items/:productId` | any active user | Set quantity |
| POST | `/orders/cart/items/:productId/increment` | any active user | Increase quantity |
| POST | `/orders/cart/items/:productId/decrement` | any active user | Decrease quantity |
| DELETE | `/orders/cart/items/:productId` | any active user | Remove item |
| POST | `/orders/checkout` | any active user | Reserve stock, create order, start payment |
| GET | `/orders` | customer/manager/admin | List orders (scoped) |
| GET | `/orders/:orderId` | customer/manager/admin | Order details (scoped) |
| POST | `/orders/:orderId/cancel` | customer/manager/admin | Cancel and release stock |
| GET | `/payments/transactions` | any active user | Legacy transaction history |
| GET | `/payments/payments` | any active user | Payment history (scoped) |
| GET | `/payments/status/:orderId` | customer/manager/admin | Payment status for an order |
| GET | `/payments/payments/:paymentId` | customer/manager/admin | Payment record by ID |
| POST | `/payments/verify-stripe-session` | any active user | Verify Stripe checkout session |
| POST | `/ai/ask` | any active user | Catalogue-aware Gemini assistant |
| POST | `/ai/recommendations` | any active user | Product alternatives |
| POST | `/ai/meal-plans/weekly` | any active user | Weekly meal plan |
| POST | `/ai/units/explain` | any active user | Unit/quantity explanation |
| GET | `/dashboard/customer` | customer | Customer analytics |

### Admin / Store manager

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/managers` | admin | Create store manager |
| GET | `/auth/users` | admin | List users |
| PATCH | `/auth/users/:userId` | admin | Update user role/active state |
| POST | `/stores` | admin/manager | Create store |
| PATCH | `/stores/:storeId/manager` | admin | Assign store manager |
| PATCH | `/stores/:storeId/activation` | admin | Activate/deactivate/approve store |
| PATCH | `/stores/:storeId` | admin/manager | Update own store |
| DELETE | `/stores/:storeId` | admin/manager | Delete own store |
| POST | `/stores/:storeId/logo` | admin/manager | Upload logo |
| POST | `/stores/:storeId/cover` | admin/manager | Upload cover image |
| POST | `/categories` | admin/manager | Create category |
| PATCH | `/categories/:categoryId` | admin/manager | Update category |
| DELETE | `/categories/:categoryId` | admin/manager | Delete category |
| POST | `/categories/:categoryId/image` | admin/manager | Upload category image |
| POST | `/products` | admin/manager | Create product in own store |
| PATCH | `/products/:productId` | admin/manager | Update product in own store |
| DELETE | `/products/:productId` | admin/manager | Delete product in own store |
| POST | `/products/:productId/images` | admin/manager | Upload product images |
| PATCH | `/orders/:orderId/status` | admin/manager | Fulfillment status |
| GET | `/dashboard/admin` | admin | Aggregated admin analytics |
| GET | `/dashboard/manager` | manager | Store manager analytics |

## Data model

`User`, `Store`, `Category`, `Product`, `Cart`, `Order`, `Payment`, and `Transaction` Mongoose models include timestamps and indexes. Orders use `pending`, `confirmed`, `processing`, `ready_for_delivery`, `out_for_delivery`, `delivered`, and `cancelled` statuses; `preparing` is retained for backward compatibility. Payments use `pending`, `paid`, `failed`, `cancelled`, and `refunded`.

All responses use JSON. Success: `{ success, statusCode, message, data, meta? }`. Errors: `{ success, statusCode, message, code, details?, data: null }`.

## Security and business rules

- Better Auth sessions (cookie) and legacy JWT bearer tokens; Better Auth handles password hashing.
- Zod validation on all mutating and query endpoints; centralized error handler.
- Helmet, CORS allowlist, rate limiting, no secrets in source.
- Roles and store ownership are enforced in middleware and services.
- MongoDB transactions plus `stock`/`reservedStock` prevent overselling; reservations are released on cancellation/payment failure and consumed on delivery.
- SSLCommerz callbacks require a valid `verify_key`/`verify_sign` signature and a successful transaction validation API check with matching amount/currency/order ID. Stripe callbacks require webhook signature and server-side session verification.

## External integrations without credentials

Startup remains possible when credentials are absent, but the related feature returns a clear configuration error: Google (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`), Cloudinary (`CLOUDINARY_*`), SSLCommerz (`SSLCOMMERZ_*`), Stripe (`STRIPE_*`), Gemini (`GEMINI_API_KEY`).

## Production

```bash
npm ci --omit=dev
npm run build
npm start
```

Docker:

```bash
docker build -t freshora-server .
docker run --env-file .env -p 9000:9000 freshora-server
```

Use a MongoDB Atlas replica set for transaction support, terminate TLS at a reverse proxy, set `NODE_ENV=production`, configure `CLIENT_URL`, `SERVER_URL`, and `BETTER_AUTH_URL`. Register the SSLCommerz IPN URL as `${SERVER_URL}/api/v1/payments/sslcommerz/ipn` and (if using Stripe) the webhook URL `/api/v1/payments/stripe/webhook`.

## Verification

Run `npm install`, `npm run build`, and `npm test`. The Vitest suite covers route registration, validation, auth protection, security headers, authorization scoping, and payment signature verification.
