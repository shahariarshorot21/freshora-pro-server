# FresHora API Reference

Base URL: `http://localhost:9000/api/v1` (or your deployed `SERVER_URL`). All bodies are JSON unless noted. Successful responses use `{ success, statusCode, message, data, meta? }`; failures use `{ success, statusCode, message, code, details?, data: null }`.

## Authentication

Better Auth native endpoints are mounted at `/api/v1/auth/better`:

| Method | Path | Body / purpose |
| --- | --- | --- |
| POST | `/sign-up/email` | `{ name, email, password, phone?, role? }` — creates a session cookie |
| POST | `/sign-in/email` | `{ email, password }` — creates a session cookie |
| POST | `/sign-in/social` | `{ provider: "google", callbackURL }` or `{ provider: "google", idToken: { token } }` |
| GET | `/get-session` | Returns the current session; requires Better Auth cookie |
| POST | `/sign-out` | Invalidates the session |

Compatibility endpoints under `/api/v1/auth`:

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/register` | Customer registration; returns JWT and sets Better Auth cookie |
| POST | `/login` | Email/password; returns JWT and sets Better Auth cookie |
| POST | `/google` | `{ idToken }`; uses Better Auth social sign-in when configured |
| POST | `/refresh` | `{ refreshToken }`; legacy JWT rotation |
| POST | `/logout` | Requires session or JWT; clears Better Auth cookie |
| GET | `/me` | Profile |
| PATCH | `/me` | `{ name?, phone?, avatarUrl? }` |
| POST | `/me/addresses` | Address object |
| PATCH | `/me/addresses/:addressId` | Partial address |
| DELETE | `/me/addresses/:addressId` | Remove address |
| POST | `/managers` | Admin: create store manager |
| GET | `/users` | Admin: list users |
| PATCH | `/users/:userId` | Admin: `{ name?, role?, isActive? }` |

Protected endpoints accept `Authorization: Bearer <token>` or the Better Auth session cookie.

## Stores and categories

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/stores` | public | `page, limit, sort, order, search, city, isActive` |
| GET | `/stores/:storeId` | public | Store details |
| POST | `/stores` | admin/manager | Store body; managers must use their own `managerId` |
| PATCH | `/stores/:storeId/manager` | admin | `{ managerId }` |
| PATCH | `/stores/:storeId/activation` | admin | `{ isActive, isApproved? }` |
| PATCH | `/stores/:storeId` | admin/manager | Partial store body |
| DELETE | `/stores/:storeId` | admin/manager | Delete store |
| POST | `/stores/:storeId/logo` | admin/manager | multipart `image` |
| POST | `/stores/:storeId/cover` | admin/manager | multipart `image` |
| GET | `/categories` | public | `page, limit, search` |
| GET | `/categories/:categoryId` | public | Category details |
| POST/PATCH/DELETE | `/categories[/:categoryId]` | admin/manager | Category CRUD |
| POST | `/categories/:categoryId/image` | admin/manager | multipart `image` |

## Products

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/products` | public | `page, limit, sort, order, search, category, store, minPrice, maxPrice, isFeatured, inStock` |
| GET | `/products/:productId` | public | Product details |
| POST | `/products` | admin/manager | `{ storeId, categoryId, name, sku, price, stock, imageUrls?, compareAtPrice?, unit? }` |
| PATCH | `/products/:productId` | admin/manager | Partial product update |
| DELETE | `/products/:productId` | admin/manager | Delete product |
| POST | `/products/:productId/images` | admin/manager | multipart `images` |

## Cart and checkout

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/orders/cart` | — | Cart with `subtotal`, `deliveryFee`, `total` |
| DELETE | `/orders/cart` | — | Clear cart |
| POST | `/orders/cart/items` | `{ productId, quantity }` | Add/merge item |
| PATCH | `/orders/cart/items/:productId` | `{ quantity }` | Set quantity |
| POST | `/orders/cart/items/:productId/increment` | `{ quantity? }` | Default delta 1 |
| POST | `/orders/cart/items/:productId/decrement` | `{ quantity? }` | Default delta 1; removes at zero |
| DELETE | `/orders/cart/items/:productId` | — | Remove item |
| POST | `/orders/checkout` | `{ deliveryAddress, contactPhone?, note?, paymentProvider }` | `paymentProvider`: `sslcommerz` or `stripe`; returns order, checkout URL, transaction, payment |

## Orders

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/orders` | customer/manager/admin | `page, limit, status, storeId`; scoped by role |
| GET | `/orders/:orderId` | customer/manager/admin | Scoped order details |
| POST | `/orders/:orderId/cancel` | customer/manager/admin | `{ reason? }`; releases stock reservations |
| PATCH | `/orders/:orderId/status` | admin/manager | `{ status }` — `confirmed`, `processing`, `ready_for_delivery`, `out_for_delivery`, `delivered` |

Order statuses: `pending`, `confirmed`, `processing`, `ready_for_delivery`, `out_for_delivery`, `delivered`, `cancelled` (`preparing` is accepted for legacy records).

## Payments

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| POST | `/payments/sslcommerz/ipn` | public | Verified SSLCommerz IPN |
| POST | `/payments/stripe/webhook` | public | Optional Stripe webhook |
| ALL | `/payments/success/:orderId` | public | Verified provider callback |
| ALL | `/payments/fail/:orderId` | public | Verified provider callback |
| ALL | `/payments/cancel/:orderId` | public | Verified provider callback |
| GET | `/payments/transactions` | authenticated | Legacy transactions |
| GET | `/payments/payments` | authenticated | Payment records |
| GET | `/payments/status/:orderId` | customer/manager/admin | Payment for order |
| GET | `/payments/payments/:paymentId` | customer/manager/admin | Payment by ID |
| POST | `/payments/verify-stripe-session` | authenticated | `{ sessionId }` |

SSLCommerz callbacks are only accepted with a valid `verify_sign` and a matching validation API response.

## Gemini assistant

| Method | Path | Body |
| --- | --- | --- |
| POST | `/ai/ask` | `{ message, conversation?, storeId?, categoryId? }` |
| POST | `/ai/recommendations` | `{ productName?, categoryId?, storeId?, budget?, limit? }` |
| POST | `/ai/meal-plans/weekly` | `{ householdSize, days, dietaryPreference?, storeId? }` |
| POST | `/ai/units/explain` | `{ productName, quantity, unit }` |

All AI endpoints use the active product catalogue as context and never invent prices.

## Dashboards

| Method | Path | Access |
| --- | --- | --- |
| GET | `/dashboard/admin` | admin |
| GET | `/dashboard/manager` | store manager |
| GET | `/dashboard/customer` | customer |

## Legacy item module

`/items` is preserved from the original project for backward compatibility.
