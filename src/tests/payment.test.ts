import './setupEnv.js';
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { verifySslCommerzIpn } from '../utils/payment.js';

function md5(value: string): string {
  return crypto.createHash('md5').update(value).digest('hex');
}

describe('payment callback security', () => {
  it('validates the SSLCommerz signature using verify_key fields and a hashed store password', () => {
    const payload = {
      tran_id: 'order-1',
      status: 'VALID',
      amount: '120.00',
      verify_key: 'tran_id,status,amount',
    };
    const hashedPassword = md5(process.env.SSLCOMMERZ_STORE_PASSWORD ?? '');
    const signed = [
      'amount=120.00',
      'status=VALID',
      `store_passwd=${hashedPassword}`,
      'tran_id=order-1',
    ].join('&');

    expect(verifySslCommerzIpn({ ...payload, verify_sign: md5(signed) })).toBe(true);
    expect(verifySslCommerzIpn({ ...payload, verify_sign: 'invalid' })).toBe(false);
  });

  it('rejects unverified payment callbacks without changing order state', async () => {
    for (const path of ['success', 'fail', 'cancel']) {
      const response = await request(app).post(`/api/v1/payments/${path}`).send({ orderId: '507f1f77bcf86cd799439011' });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('UNVERIFIED_CALLBACK');
    }
  });
});
