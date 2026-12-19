import type { Request, Response } from 'express';
import { PAYMENT_STATUS } from '../constants/index.js';
import { AppError } from '../errors/AppError.js';
import * as paymentService from '../services/payment.service.js';
import { verifyStripeWebhook } from '../utils/payment.js';
import { sendResponse } from '../utils/sendResponse.js';

export async function stripeWebhook(req: Request, res: Response): Promise<void> {
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string') throw AppError.badRequest('Stripe signature missing', 'SIGNATURE_MISSING');
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
  const event = verifyStripeWebhook(rawBody, signature);

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = event.data.object as { metadata?: { orderId?: string }; id: string };
    if (session.metadata?.orderId) {
      await paymentService.markPayment(session.metadata.orderId, PAYMENT_STATUS.PAID, {
        checkoutSessionId: session.id,
        providerTransactionId: session.id,
        rawPayload: event.data.object as unknown as Record<string, unknown>,
      });
    }
  }
  sendResponse(res, { statusCode: 200, message: 'Webhook received' });
}

export async function sslCommerzIpn(req: Request, res: Response): Promise<void> {
  const payload = Object.fromEntries(
    Object.entries(req.body ?? {}).map(([key, value]) => [key, String(value)]),
  );
  const { verifySslCommerzIpn } = await import('../utils/payment.js');
  if (!verifySslCommerzIpn(payload)) throw AppError.unauthorized('Invalid IPN verification key', 'INVALID_IPN');
  const status = payload.status === 'VALID' ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.FAILED;
  await paymentService.markPayment(payload.tran_id, status, {
    providerTransactionId: payload.bank_tran_id ?? payload.tran_id,
    rawPayload: payload,
  });
  sendResponse(res, { statusCode: 200, message: 'IPN processed' });
}
