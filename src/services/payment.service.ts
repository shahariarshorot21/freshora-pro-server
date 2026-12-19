import { AppError } from '../errors/AppError.js';
import { ORDER_STATUS, PAYMENT_PROVIDERS, PAYMENT_STATUS } from '../constants/index.js';
import { Order } from '../models/Order.js';
import { Transaction } from '../models/Transaction.js';
import { retrieveStripeSession } from '../utils/payment.js';
import { toPlain } from '../utils/toPlain.js';

export async function markPayment(
  orderId: string,
  status: string,
  details: { providerTransactionId?: string; paymentIntentId?: string; checkoutSessionId?: string; rawPayload?: Record<string, unknown> },
): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (order.paymentStatus === PAYMENT_STATUS.PAID && status !== PAYMENT_STATUS.PAID) {
    throw AppError.conflict('Paid order cannot change payment state', 'PAID_ORDER_LOCKED');
  }

  order.paymentStatus = status;
  if (details.checkoutSessionId) order.checkoutSessionId = details.checkoutSessionId;
  if (details.providerTransactionId) order.paymentReference = details.providerTransactionId;
  if (status === PAYMENT_STATUS.PAID && order.status === ORDER_STATUS.PENDING) order.status = ORDER_STATUS.CONFIRMED;
  if (status === PAYMENT_STATUS.CANCELLED && order.status === ORDER_STATUS.PENDING) {
    order.status = ORDER_STATUS.CANCELLED;
    order.cancelledAt = new Date();
  }
  await order.save();

  const setFields: Record<string, unknown> = { status, ...details };
  if (status === PAYMENT_STATUS.PAID) setFields.verifiedAt = new Date();
  const update = { $set: setFields };
  await Transaction.updateOne(
    { orderId: order._id, ...(details.providerTransactionId ? { providerTransactionId: details.providerTransactionId } : {}), ...(details.checkoutSessionId ? { checkoutSessionId: details.checkoutSessionId } : {}) },
    update,
    { upsert: true },
  );
  return toPlain(order as never);
}

export async function verifyStripeCheckout(sessionId: string): Promise<Record<string, unknown>> {
  const session = await retrieveStripeSession(sessionId);
  const orderId = String(session.metadata?.orderId ?? '');
  if (!/^[a-fA-F0-9]{24}$/.test(orderId)) throw AppError.badRequest('Invalid session metadata', 'INVALID_SESSION');
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (session.payment_status !== 'paid' || session.amount_total !== Math.round(order.total * 100) || session.currency !== 'bdt') {
    throw AppError.badRequest('Payment verification failed', 'PAYMENT_NOT_VERIFIED');
  }
  return markPayment(orderId, PAYMENT_STATUS.PAID, {
    checkoutSessionId: session.id,
    paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
    providerTransactionId: session.id,
    rawPayload: { payment_status: session.payment_status, amount_total: session.amount_total, currency: session.currency },
  });
}

export async function listTransactions(userId: string): Promise<Record<string, unknown>[]> {
  return Transaction.find({ userId }).sort({ createdAt: -1 }).lean() as unknown as Record<string, unknown>[];
}
