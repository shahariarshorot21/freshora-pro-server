import './setupEnv.js';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import router from '../routes/index.js';
import { registerSchema } from '../validations/auth.validation.js';
import { createProductSchema } from '../validations/catalog.validation.js';
import { checkoutSchema } from '../validations/order.validation.js';

describe('GreenBasket backend', () => {
  it('serves health and root endpoints with the standard response shape', async () => {
    for (const path of ['/', '/health']) {
      const response = await request(app).get(path);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, statusCode: 200, message: expect.any(String), data: expect.any(Object) });
    }
  });

  it('sets security headers', async () => {
    const response = await request(app).get('/health');
    expect(response.headers['x-dns-prefetch-control']).toBe('off');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('returns structured validation errors', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({ email: 'bad', password: 'short' });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ success: false, statusCode: 400, code: 'VALIDATION_ERROR', data: null });
    expect(response.body.details.length).toBeGreaterThan(0);
  });

  it('protects authenticated routes', async () => {
    const endpoints = [
      ['get', '/api/v1/auth/me'],
      ['get', '/api/v1/orders'],
      ['get', '/api/v1/dashboard/customer'],
      ['post', '/api/v1/ai/ask'],
      ['post', '/api/v1/payments/verify-stripe-session'],
    ] as const;
    for (const [method, path] of endpoints) {
      const response = await request(app)[method](path).send({});
      expect(response.status).toBe(401);
      expect(response.body.code).toBe('NO_TOKEN');
    }
  });

  it('returns a structured 404 for unknown routes', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('registers all required API route groups', () => {
    const paths = router.stack.map((layer) => (layer as unknown as { rawPath?: string }).rawPath ?? '');
    for (const group of ['auth', 'stores', 'categories', 'products', 'orders', 'payments', 'dashboard', 'ai', 'items']) {
      expect(paths).toContain(`/${group}`);
    }
  });

  it('validates core request schemas', () => {
    expect(registerSchema.safeParse({ body: { name: 'Buyer', email: 'buyer@example.com', password: 'strongpass' } }).success).toBe(true);
    expect(registerSchema.safeParse({ body: { name: 'Manager', email: 'manager@example.com', password: 'strongpass', role: 'store_manager' } }).success).toBe(true);
    expect(registerSchema.safeParse({ body: { name: 'Admin', email: 'admin@example.com', password: 'strongpass', role: 'admin' } }).success).toBe(false);
    expect(createProductSchema.safeParse({
      body: {
        storeId: '507f1f77bcf86cd799439011',
        categoryId: '507f1f77bcf86cd799439012',
        name: 'Tomatoes',
        sku: 'veg-tomato',
        price: 120,
        stock: 10,
      },
    }).success).toBe(true);
    expect(checkoutSchema.safeParse({ body: { deliveryAddress: {}, paymentProvider: ' PayPal ' } }).success).toBe(false);
  });
});
