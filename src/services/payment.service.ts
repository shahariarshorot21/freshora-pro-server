import { AppError } from '../errors/AppError.js';
import { ORDER_STATUS, PAYMENT_STATUS, type PaymentStatus } from '../constants/index.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import env from '../config/env.js';
import {
  retrieveStripeSession,
  validateSslCommerzTransaction,
  verifySslCommerzIpn,
} from '../utils/payment.js';
import { assertOrderAccess } from './order.service.js';
import { withTransaction } from '../utils/transaction.js';
import { toPlain, toPlainLeanArray } from '../utils/toPlain.js';
import { asPlainRecord, type PlainRecord } from '../utils/plain.js';

const NON_RELEASABLE_STATUSES: PaymentStatus[] = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED];
const CANCELLABLE_ORDER_STATUSES = [ORDER_STATUS.PENDING, ORDER_STATUS.CONFIRMED, ORDER_STATUS.PROCESSING, ORDER_STATUS.PREPARING];

function orderIdFromMetadata(metadata: unknown): string {
  const orderId = typeof metadata === 'object' && metadata !== null
    ? asPlainRecord(metadata).orderId
    : undefined;
  return typeof orderId === 'string' && /^[a-fA-F0-9]{24}$/.test(orderId) ? orderId : '';
}

/**
 * Attach safe order and customer context for payment dashboards without
 * exposing credentials, tokens, raw gateway secrets or unrelated user fields.
 */
async function withPaymentContext(
  payments: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  if (!payments.length) return [];
  const objectIdRe = /^[a-fA-F0-9]{24}$/;
  const orderIds = [...new Set(payments
    .map((payment) => (payment.orderId ? String(payment.orderId) : ''))
    .filter((id) => objectIdRe.test(id)))];
  const userIds = [...new Set(payments
    .map((payment) => (payment.userId ? String(payment.userId) : ''))
    .filter((id) => objectIdRe.test(id)))];

  const [orders, users] = await Promise.all([
    Order.find({ _id: { $in: orderIds } }).select('orderNumber').lean(),
    User.find({ _id: { $in: userIds } }).select('name email').lean(),
  ]);
  const orderById = new Map(orders.map((order) => [String(order._id), order]));
  const userById = new Map(users.map((user) => [String(user._id), user]));

  return payments.map((payment) => {
    const order = payment.orderId ? orderById.get(String(payment.orderId)) : undefined;
    const customer = payment.userId ? userById.get(String(payment.userId)) : undefined;
    return {
      ...payment,
      orderId: String(payment.orderId ?? ''),
      userId: String(payment.userId ?? ''),
      orderNumber: order?.orderNumber ?? undefined,
      customerName: customer?.name ?? undefined,
      customerEmail: customer?.email ?? undefined,
      gateway: payment.provider,
      transactionId: payment.providerTransactionId || payment.checkoutSessionId || String(payment._id ?? ''),
      paymentDate: payment.verifiedAt || payment.createdAt,
    };
  });
}

export async function markPayment(
  orderId: string,
  status: PaymentStatus,
  details: { providerTransactionId?: string; paymentIntentId?: string; checkoutSessionId?: string; rawPayload?: Record<string, unknown>; failureReason?: string },
): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (order.paymentStatus === PAYMENT_STATUS.PAID && status !== PAYMENT_STATUS.PAID) {
    throw AppError.conflict('Paid order cannot change payment state', 'PAID_ORDER_LOCKED');
  }

  const shouldReleaseReservation = !NON_RELEASABLE_STATUSES.includes(status)
    && order.paymentStatus !== PAYMENT_STATUS.PAID
    && order.paymentStatus !== status
    && order.status !== ORDER_STATUS.CANCELLED;

  await withTransaction(async (session) => {
    if (shouldReleaseReservation) {
      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId },
          { $inc: { reservedStock: -item.quantity } },
          { session },
        );
      }
    }

    order.paymentStatus = status;
    if (details.checkoutSessionId) order.checkoutSessionId = details.checkoutSessionId;
    if (details.providerTransactionId) order.paymentReference = details.providerTransactionId;
    if (status === PAYMENT_STATUS.PAID && order.status === ORDER_STATUS.PENDING) {
      order.status = ORDER_STATUS.CONFIRMED;
    }
    if ((status === PAYMENT_STATUS.CANCELLED || status === PAYMENT_STATUS.FAILED)
      && CANCELLABLE_ORDER_STATUSES.includes(order.status as typeof CANCELLABLE_ORDER_STATUSES[number])) {
      order.status = ORDER_STATUS.CANCELLED;
      order.cancelledAt = new Date();
    }
    await order.save({ session });
  });

  const setFields: PlainRecord = {
    status,
    ...details,
    userId: order.userId,
    orderId: order._id,
    amount: order.total,
    currency: order.currency,
    provider: order.paymentProvider ?? 'unknown',
  };
  if (status === PAYMENT_STATUS.PAID) setFields.verifiedAt = new Date();
  if (status === PAYMENT_STATUS.FAILED || status === PAYMENT_STATUS.CANCELLED) {
    setFields.failureReason = details.failureReason
      ?? (typeof details.rawPayload?.message === 'string' ? details.rawPayload.message : status);
  }
  await Promise.all([
    Transaction.updateOne(
      { orderId: order._id, provider: order.paymentProvider ?? 'unknown' },
      { $set: setFields },
      { upsert: true, runValidators: true },
    ),
    Payment.updateOne(
      { orderId: order._id, provider: order.paymentProvider ?? 'unknown' },
      { $set: setFields },
      { upsert: true, runValidators: true },
    ),
  ]);
  return toPlain(order);
}

export async function verifyStripeCheckout(sessionId: string): Promise<Record<string, unknown>> {
  const session = await retrieveStripeSession(sessionId);
  const orderId = orderIdFromMetadata(session.metadata);
  if (!orderId) throw AppError.badRequest('Invalid session metadata', 'INVALID_SESSION');

  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (session.status !== 'complete'
    || session.payment_status !== 'paid'
    || session.amount_total !== Math.round(order.total * 100)
    || session.currency !== order.currency.toLowerCase()) {
    throw AppError.badRequest('Payment verification failed', 'PAYMENT_NOT_VERIFIED');
  }

  // Identical verified webhook/callback events must be idempotent.
  if (order.paymentStatus === PAYMENT_STATUS.PAID && order.checkoutSessionId === session.id) {
    return toPlain(order);
  }

  return markPayment(orderId, PAYMENT_STATUS.PAID, {
    checkoutSessionId: session.id,
    paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
    providerTransactionId: session.id,
    rawPayload: { status: session.status, payment_status: session.payment_status, amount_total: session.amount_total, currency: session.currency },
  });
}

export async function verifyStripeUnpaidSession(
  sessionId: string,
  status: typeof PAYMENT_STATUS.FAILED | typeof PAYMENT_STATUS.CANCELLED,
): Promise<Record<string, unknown>> {
  const session = await retrieveStripeSession(sessionId);
  const orderId = orderIdFromMetadata(session.metadata);
  if (!orderId) throw AppError.badRequest('Invalid session metadata', 'INVALID_SESSION');

  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (session.payment_status === 'paid') {
    throw AppError.conflict('This session was already paid; use success verification', 'PAYMENT_ALREADY_PAID');
  }
  if ((session.amount_total !== null && session.amount_total !== undefined
      && session.amount_total !== Math.round(order.total * 100))
    || (session.currency !== null && session.currency !== undefined
      && session.currency !== order.currency.toLowerCase())) {
    throw AppError.badRequest('Payment verification failed', 'PAYMENT_NOT_VERIFIED');
  }

  return markPayment(orderId, status, {
    checkoutSessionId: session.id,
    providerTransactionId: session.id,
    rawPayload: { status: session.status, payment_status: session.payment_status },
  });
}

export async function verifySslCommerzPayment(payload: Record<string, string>): Promise<Record<string, unknown>> {
  if (!verifySslCommerzIpn(payload)) {
    throw AppError.unauthorized('Invalid SSLCommerz verification signature', 'INVALID_IPN');
  }
  const orderId = payload.tran_id;
  if (!orderId) throw AppError.badRequest('Missing transaction id', 'MISSING_TRAN_ID');

  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (order.paymentProvider !== 'sslcommerz') {
    throw AppError.badRequest('Order was not created with SSLCommerz', 'PAYMENT_PROVIDER_MISMATCH');
  }

  const validation = await validateSslCommerzTransaction(payload);
  const validationStatus = typeof validation.status === 'string' ? validation.status : '';
  const validationTranId = typeof validation.tran_id === 'string' ? validation.tran_id : '';
  const validationCurrency = typeof validation.currency === 'string' ? validation.currency : '';
  const validationAmount = Number(validation.amount);
  if (!['VALID', 'VALIDATED'].includes(validationStatus)
    || validationTranId !== orderId
    || validationAmount !== order.total
    || validationCurrency !== order.currency) {
    throw AppError.badRequest('SSLCommerz transaction validation failed', 'PAYMENT_NOT_VERIFIED');
  }

  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    return toPlain(order);
  }

  return markPayment(orderId, PAYMENT_STATUS.PAID, {
    providerTransactionId: typeof validation.bank_tran_id === 'string' ? validation.bank_tran_id : payload.bank_tran_id,
    rawPayload: validation,
  });
}

export async function listTransactions(userId: string): Promise<Record<string, unknown>[]> {
  return toPlainLeanArray(await Transaction.find({ userId }).sort({ createdAt: -1 }).lean());
}

export async function listPayments(userId: string, role: string): Promise<Record<string, unknown>[]> {
  let records: Record<string, unknown>[];
  if (role === 'admin') {
    records = toPlainLeanArray(await Payment.find().sort({ createdAt: -1 }).lean());
  } else if (role === 'customer') {
    records = toPlainLeanArray(await Payment.find({ userId }).sort({ createdAt: -1 }).lean());
  } else {
    const managerOrders = await Order.find({ 'items.storeId': { $in: await managerStoreIds(userId) } }).select('_id').lean();
    records = toPlainLeanArray(await Payment.find({ orderId: { $in: managerOrders.map((order) => order._id) } }).sort({ createdAt: -1 }).lean());
  }
  return withPaymentContext(records);
}

export async function getPaymentStatus(
  orderId: string,
  userId: string,
  role: string,
): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  await assertOrderAccess(order, userId, role);
  const payment = await Payment.findOne({ orderId: order._id }).sort({ createdAt: -1 });
  if (!payment) throw AppError.notFound('Payment not found', 'PAYMENT_NOT_FOUND');
  const [enriched] = await withPaymentContext([toPlain(payment)]);
  return enriched;
}

export async function getPaymentById(
  paymentId: string,
  userId: string,
  role: string,
): Promise<Record<string, unknown>> {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw AppError.notFound('Payment not found', 'PAYMENT_NOT_FOUND');
  const order = await Order.findById(payment.orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  await assertOrderAccess(order, userId, role);
  const [enriched] = await withPaymentContext([toPlain(payment)]);
  return enriched;
}

async function managerStoreIds(userId: string): Promise<string[]> {
  const stores = await Store.find({ managerId: userId }).select('_id').lean();
  return stores.map((store) => String(store._id));
}

export function configuredPaymentProviders(): string[] {
  // Cash on delivery is always supported and requires no gateway credentials.
  const providers: string[] = ['cod'];
  if (env.stripeConfigured) providers.push('stripe');
  if (env.sslCommerzConfigured) providers.push('sslcommerz');
  return providers;
}
