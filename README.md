# GreenBasket Backend API

Server-side implementation for the GreenBasket Smart Grocery Marketplace & Delivery System. This project is backend-only and is independent of the frontend.

## Stack

Node.js, Express.js, TypeScript, MongoDB Atlas/Mongoose, JWT, Google OAuth, Zod, bcrypt, Cloudinary, Stripe/SSLCommerz, Google Gemini, helmet, express-rate-limit, dotenv, Vitest.

## Quick start

```bash
npm install
cp .env.example .env
# fill in required values in .env
npm run dev
```

Required environment variables: `DATABASE_URL`, `JWT_ACCESS_SECRET` (16+ chars). Set `SERVER_URL` to the public backend origin so provider callbacks point to the API. For full functionality also configure `GOOGLE_CLIENT_ID`, Cloudinary keys, a payment provider, and `GEMINI_API_KEY`. See `.env.example`.

## Scripts

- `npm run dev` — development server with tsx/nodemon
- `npm run build` — TypeScript production build into `dist/`
- `npm start` — run compiled production server
- `npm run type-check` — TypeScript type checking only
- `npm test` — Vitest suite

## Architecture

```
src/
  config/        env + mongoose connection
  constants/     roles, order/payment statuses
  controllers/   HTTP adapters
  errors/        AppError
  interfaces/    domain interfaces
  middlewares/   auth, validation, upload, error handling
  models/        Mongoose schemas
  routes/        Express routers
  services/      business logic and integrations
  types/         ambient types
  utils/         responses, jwt, pagination, payments, Cloudinary, transactions
  validations/   Zod request schemas
  modules/item/  preserved legacy item module
```

## API endpoints

Base URL: `/api/v1`

### Public

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/` | API information |
| GET | `/health` | Health check |
| POST | `/auth/register` | Customer/manager registration |
| POST | `/auth/login` | Email/password login |
| POST | `/auth/google` | Google ID token sign-in |
| POST | `/auth/refresh` | Refresh access token |
| GET | `/stores` | List/search stores |
| GET | `/stores/:storeId` | Store details |
| GET | `/categories` | List categories |
| GET | `/categories/:categoryId` | Category details |
| GET | `/products` | Search/filter/sort/paginate products |
| GET | `/products/:productId` | Product details |
| POST | `/payments/stripe/webhook` | Stripe webhook (signature verified) |
| POST | `/payments/sslcommerz/ipn` | SSLCommerz IPN (signature and validation API checked) |
| ALL | `/payments/success[/:orderId]` | Payment success callback |
| ALL | `/payments/fail[/:orderId]` | Payment fail callback |
| ALL | `/payments/cancel[/:orderId]` | Payment cancel callback |

### Authenticated

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/auth/me` | any active user | Profile |
| PATCH | `/auth/me` | any active user | Update profile |
| POST | `/auth/me/addresses` | any active user | Add delivery address |
| PATCH | `/auth/me/addresses/:addressId` | any active user | Update address |
| DELETE | `/auth/me/addresses/:addressId` | any active user | Delete address |
| GET | `/orders/cart` | any active user | Get cart |
| POST | `/orders/cart/items` | any active user | Add to cart |
| PATCH | `/orders/cart/items/:productId` | any active user | Update quantity |
| DELETE | `/orders/cart/items/:productId` | any active user | Remove item |
| POST | `/orders/checkout` | any active user | Reserve stock, create order, start payment |
| GET | `/orders` | customer/manager/admin | List orders (scoped) |
| GET | `/orders/:orderId` | customer/manager/admin | Order details (scoped) |
| POST | `/orders/:orderId/cancel` | customer/manager/admin | Cancel and release stock |
| GET | `/payments/transactions` | any active user | User transactions |
| POST | `/payments/verify-stripe-session` | any active user | Verify Stripe checkout session server-side |
| POST | `/ai/ask` | any active user | Gemini grocery assistant |
| GET | `/dashboard/customer` | customer | Customer analytics |

### Admin / Store manager

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/managers` | admin | Create store manager |
| GET | `/auth/users` | admin | List users |
| PATCH | `/auth/users/:userId` | admin | Update user role/active state |
| POST | `/stores` | admin/manager | Create store |
| PATCH | `/stores/:storeId` | admin/manager | Update own store (manager scope enforced) |
| DELETE | `/stores/:storeId` | admin/manager | Delete own store (manager scope enforced) |
| POST | `/stores/:storeId/logo` | admin/manager | Upload logo to Cloudinary |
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

All requests and responses use JSON. Successful responses follow `{ success, statusCode, message, data, meta? }`; errors follow `{ success, statusCode, message, code, details?, data: null }`.

## Security and business rules

- JWT access tokens on protected routes; optional rotating refresh token.
- Roles: `customer`, `store_manager`, `admin`. Managers can only mutate their own stores/products/orders.
- Customers can only read their own profile, cart, orders, addresses, and transactions.
- MongoDB transactions plus `stock`/`reservedStock` prevent overselling; reservations are released on cancellation and consumed on delivery.
- Payment success is verified by Stripe webhook signature plus server-side session retrieval with amount/currency/status checks, or by SSLCommerz `verify_key`/`verify_sign` validation plus the transaction validation API. Public success/fail/cancel callbacks reject unverified payloads.
- Secrets are read only from environment variables; `.env` is gitignored.

## External integrations without credentials

If a credential is absent, startup remains possible but the related feature returns a clear configuration error: Google OAuth (`GOOGLE_CLIENT_ID`), Cloudinary (`CLOUDINARY_*`), Stripe (`STRIPE_*`), SSLCommerz (`SSLCOMMERZ_*`), Gemini (`GEMINI_API_KEY`). Configure them in `.env` to enable those endpoints.

## Production

```bash
npm ci --omit=dev
npm run build
npm start
```

Or build the Docker image:

```bash
docker build -t greenbasket-server .
docker run --env-file .env -p 9000:9000 greenbasket-server
```

Use a MongoDB Atlas replica set for transaction support, terminate TLS at a reverse proxy, set `NODE_ENV=production`, configure `CLIENT_URL` and `SERVER_URL`, and register the Stripe webhook URL `/api/v1/payments/stripe/webhook`. Configure the SSLCommerz IPN URL as `${SERVER_URL}/api/v1/payments/sslcommerz/ipn`.

## Verification

- `npm run build` — passes
- `npm test` — 10 tests passing
- Public routes and protected-route enforcement are covered by the Vitest suite.
