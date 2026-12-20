import './setupEnv.js';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { ORDER_STATUS } from '../constants/index.js';
import { Payment } from '../models/Payment.js';
import { aiMealPlanSchema } from '../validations/ai.validation.js';
import { cartQuantityDeltaSchema } from '../validations/order.validation.js';

describe('FresHora specification contract', () => {
  it('includes the required fulfillment statuses', () => {
    expect(ORDER_STATUS.PROCESSING).toBe('processing');
    expect(ORDER_STATUS.READY_FOR_DELIVERY).toBe('ready_for_delivery');
    expect(ORDER_STATUS.PREPARING).toBe('preparing');
  });

  it('defines the Payment domain model fields', () => {
    expect(Payment.schema.path('orderId')).toBeDefined();
    expect(Payment.schema.path('providerTransactionId')).toBeDefined();
    expect(Payment.schema.path('failureReason')).toBeDefined();
    expect(Payment.schema.path('verifiedAt')).toBeDefined();
  });

  it('validates new assistant and cart requests', () => {
    expect(aiMealPlanSchema.safeParse({ body: { householdSize: 2, days: 7 } }).success).toBe(true);
    expect(aiMealPlanSchema.safeParse({ body: { householdSize: 0, days: 7 } }).success).toBe(false);
    expect(cartQuantityDeltaSchema.safeParse({
      params: { productId: '507f1f77bcf86cd799439011' },
      body: {},
    }).success).toBe(true);
  });

  it('protects the newly added assistant, payment, and logout endpoints', async () => {
    const endpoints = [
      ['post', '/api/v1/auth/logout'],
      ['post', '/api/v1/ai/recommendations'],
      ['post', '/api/v1/ai/meal-plans/weekly'],
      ['post', '/api/v1/ai/units/explain'],
      ['get', '/api/v1/payments/payments'],
      ['get', '/api/v1/payments/status/507f1f77bcf86cd799439011'],
    ] as const;
    for (const [method, path] of endpoints) {
      const response = await request(app)[method](path).send({});
      expect(response.status).toBe(401);
      expect(response.body.code).toBe('NO_TOKEN');
    }
  });
});
