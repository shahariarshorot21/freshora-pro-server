import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { PAYMENT_STATUS } from '../constants/index.js';
import * as paymentService from '../services/payment.service.js';
import { verifyStripeWebhook } from '../utils/payment.js';
import { sendResponse } from '../utils/sendResponse.js';
import { asPlainRecord } from '../utils/plain.js';

export async function stripeWebhook(req: Request, res: Response): Promise<void> {
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string') throw AppError.badRequest('Stripe signature missing', 'SIGNATURE_MISSING');
  const attachedRawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const rawBody = attachedRawBody ?? (Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})));
  const event = verifyStripeWebhook(rawBody, signature);

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = asPlainRecord(event.data.object);
    const sessionId = typeof session.id === 'string' ? session.id : '';
    if (session.payment_status !== 'paid') {
      sendResponse(res, { statusCode: 200, message: 'Webhook received; payment still processing' });
      return;
    }
    if (sessionId) await paymentService.verifyStripeCheckout(sessionId);
  }

  if (event.type === 'checkout.session.expired') {
    const sessionId = typeof asPlainRecord(event.data.object).id === 'string'
      ? String(asPlainRecord(event.data.object).id)
      : '';
    if (sessionId) await paymentService.verifyStripeUnpaidSession(sessionId, PAYMENT_STATUS.CANCELLED);
  }

  if (event.type === 'checkout.session.async_payment_failed') {
    const session = asPlainRecord(event.data.object);
    if (session.payment_status === 'paid') {
      sendResponse(res, { statusCode: 200, message: 'Webhook received; session already paid' });
      return;
    }
    const sessionId = typeof session.id === 'string' ? session.id : '';
    if (sessionId) await paymentService.verifyStripeUnpaidSession(sessionId, PAYMENT_STATUS.FAILED);
  }

  sendResponse(res, { statusCode: 200, message: 'Webhook received' });
}

export async function configuredProviders(req: Request, res: Response): Promise<void> {
  void req;
  sendResponse(res, {
    statusCode: 200,
    message: 'Configured payment providers retrieved',
    data: { providers: paymentService.configuredPaymentProviders() },
  });
}

export async function sslCommerzIpn(req: Request, res: Response): Promise<void> {
  const payload = Object.fromEntries(
    Object.entries(req.body ?? {}).map(([key, value]) => [key, String(value)]),
  );
  await paymentService.verifySslCommerzPayment(payload);
  sendResponse(res, { statusCode: 200, message: 'IPN processed' });
}

function actor(req: Request): { userId: string; role: string } {
  if (!req.user) throw AppError.unauthorized();
  return { userId: req.user.userId, role: req.user.role };
}

export async function listPayments(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  const data = await paymentService.listPayments(userId, role);
  sendResponse(res, { statusCode: 200, message: 'Payment history retrieved', data, meta: { total: data.length } });
}

export async function paymentStatus(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  const data = await paymentService.getPaymentStatus(String(req.params.orderId), userId, role);
  sendResponse(res, { statusCode: 200, message: 'Payment status retrieved', data });
}

export async function paymentById(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  const data = await paymentService.getPaymentById(String(req.params.paymentId), userId, role);
  sendResponse(res, { statusCode: 200, message: 'Payment retrieved', data });
}
