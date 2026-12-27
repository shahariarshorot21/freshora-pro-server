import type { ClientSession } from 'mongoose';
import { AppError } from '../errors/AppError.js';
import {
  ACTIVE_ORDER_STATUSES,
  CANCELLABLE_STATUSES,
  ORDER_STATUS,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUS,
  type PaymentProvider,
} from '../constants/index.js';
import { Cart } from '../models/Cart.js';
import { Store } from '../models/Store.js';
import { User } from '../models/User.js';
import { Order, type OrderDocument } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Payment } from '../models/Payment.js';
import { Transaction } from '../models/Transaction.js';
import { getPagination, type PaginationOptions } from '../utils/pagination.js';
import { withTransaction } from '../utils/transaction.js';
import { toPlain, toPlainLean, toPlainLeanArray } from '../utils/toPlain.js';
import { asPlainRecord } from '../utils/plain.js';
import { randomOrderNumber } from '../utils/slug.js';
import { getPaymentProvider, initiatePayment } from '../utils/payment.js';
import * as cartService from './cart.service.js';
import { DELIVERY_FEE } from './cart.service.js';
import type { IOrder } from '../interfaces/catalog.interface.js';

interface CheckoutInput {
  deliveryAddress: Record<string, unknown>;
  contactPhone?: string;
  note?: string;
  paymentProvider: PaymentProvider;
  productIds?: string[];
}

async function releaseOrderReservation(order: OrderDocument, session: ClientSession): Promise<void> {
  for (const item of order.items) {
    await Product.updateOne(
      { _id: item.productId },
      { $inc: { reservedStock: -item.quantity } },
      { session },
    );
  }
}

export async function checkout(userId: string, input: CheckoutInput): Promise<{
  order: Record<string, unknown>;
  checkoutUrl: string;
  transaction: Record<string, unknown>;
  payment: Record<string, unknown>;
}> {
  const provider = getPaymentProvider(input.paymentProvider);
  const delivery = asPlainRecord(input.deliveryAddress);
  const rawPhone = input.contactPhone ?? (typeof delivery.phone === 'string' ? delivery.phone : '');
  const contactPhone = rawPhone.trim();
  if (!contactPhone) throw AppError.badRequest('Delivery contact phone is required', 'CONTACT_PHONE_REQUIRED');

  const cart = await Cart.findOne({ userId });
  if (!cart || !cart.items.length) throw AppError.badRequest('Cart is empty', 'EMPTY_CART');

  // Only product ids from the user's own server-side cart may be selected;
  // prices, quantities, totals and delivery fees always come from the server.
  const selectedIds = input.productIds?.length
    ? new Set(input.productIds)
    : null;
  const selectedItems = selectedIds
    ? cart.items.filter((item) => selectedIds.has(item.productId.toString()))
    : cart.items;
  if (!selectedItems.length) throw AppError.badRequest('No selected cart items', 'EMPTY_SELECTION');
  const subtotal = Math.round(selectedItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
  const deliveryFee = selectedItems.length ? DELIVERY_FEE : 0;
  const total = Math.round((subtotal + deliveryFee) * 100) / 100;

  const order = await withTransaction(async (session) => {
    for (const item of selectedItems) {
      const released = await Product.updateOne(
        { _id: item.productId, isActive: true, approvalStatus: 'approved' },
        { $inc: { reservedStock: item.quantity } },
        { session },
      );
      if (released.matchedCount === 0) throw AppError.notFound('Product unavailable', 'PRODUCT_NOT_FOUND');
      const product = await Product.findById(item.productId).session(session);
      if (!product || product.stock - product.reservedStock < 0) {
        throw AppError.conflict(`Insufficient stock for ${item.name}`, 'INSUFFICIENT_STOCK');
      }
      const storeActive = await Store.exists({ _id: item.storeId, isActive: true, isApproved: true }).session(session);
      if (!storeActive) throw AppError.conflict(`Store unavailable for ${item.name}`, 'STORE_UNAVAILABLE');
    }

    const created = await Order.create(
      [{
        orderNumber: randomOrderNumber(),
        userId: cart.userId,
        items: selectedItems.map((item) => ({
          productId: item.productId,
          storeId: item.storeId,
          name: item.name,
          image: item.image,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
        })),
        deliveryAddress: delivery,
        contactPhone,
        note: input.note?.trim() || undefined,
        subtotal,
        deliveryFee,
        total,
        status: ORDER_STATUS.PENDING,
        paymentStatus: PAYMENT_STATUS.PENDING,
        paymentProvider: provider,
      }],
      { session },
    );
    if (selectedIds) {
      cart.items = cart.items.filter((item) => !selectedIds.has(item.productId.toString()));
      cart.subtotal = Math.round(cart.items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
      cart.deliveryFee = cart.items.length ? DELIVERY_FEE : 0;
      cart.total = Math.round((cart.subtotal + cart.deliveryFee) * 100) / 100;
      await cart.save({ session });
    } else {
      await cartService.clearCart(userId, session);
    }
    return created[0] as OrderDocument;
  });

  let payment;
  try {
    payment = await initiatePayment(order, provider);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Payment session could not be created';
    await withTransaction(async (session) => {
      await releaseOrderReservation(order, session);
      order.status = ORDER_STATUS.CANCELLED;
      order.cancelledAt = new Date();
      order.cancellationReason = reason;
      order.paymentStatus = PAYMENT_STATUS.CANCELLED;
      await order.save({ session });
    });
    throw error;
  }

  order.checkoutSessionId = payment.sessionId;
  await order.save();

  const [transaction, paymentRecord] = await Promise.all([
    Transaction.create({
      userId: order.userId,
      orderId: order._id,
      provider,
      providerTransactionId: payment.sessionId ?? payment.reference,
      checkoutSessionId: payment.sessionId,
      amount: order.total,
      currency: order.currency,
      status: PAYMENT_STATUS.PENDING,
    }),
    Payment.create({
      userId: order.userId,
      orderId: order._id,
      provider,
      providerTransactionId: payment.sessionId ?? payment.reference,
      checkoutSessionId: payment.sessionId,
      amount: order.total,
      currency: order.currency,
      status: PAYMENT_STATUS.PENDING,
    }),
  ]);

  return {
    order: toPlain(order),
    checkoutUrl: payment.checkoutUrl,
    transaction: toPlain(transaction),
    payment: toPlain(paymentRecord),
  };
}

async function managerStoreIds(userId: string): Promise<string[]> {
  const stores = await Store.find({ managerId: userId }).select('_id').lean();
  return stores.map((store) => String(store._id));
}

const CUSTOMER_FIELDS = 'name email phone';

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;

async function withCustomer<T extends { userId?: unknown }>(orders: T[]): Promise<Array<T & { customer?: { name: string; email: string; phone?: string } | null }>> {
  const ids = [...new Set(orders
    .map((order) => (order.userId ? String(order.userId) : ''))
    .filter((id) => OBJECT_ID_RE.test(id)))];
  if (!ids.length) return orders;
  const users = await User.find({ _id: { $in: ids } }).select(CUSTOMER_FIELDS).lean();
  const byId = new Map(users.map((user) => [String(user._id), {
    name: user.name,
    email: user.email,
    ...(user.phone ? { phone: user.phone } : {}),
  }]));
  return orders.map((order) => ({
    ...order,
    customer: order.userId ? (byId.get(String(order.userId)) ?? null) : null,
  }));
}

export async function listOrders(
  userId: string,
  role: string,
  options: PaginationOptions & { status?: string; storeId?: string },
): Promise<{ orders: Record<string, unknown>[]; meta: Record<string, number> }> {
  const { page, limit, skip } = getPagination(options);
  const filter: Record<string, unknown> = {};
  if (role === 'customer') filter.userId = userId;
  if (role === 'store_manager') {
    const allowedStoreIds = await managerStoreIds(userId);
    if (options.storeId && !allowedStoreIds.includes(options.storeId)) {
      return { orders: [], meta: { page, limit, total: 0, totalPage: 0 } };
    }
    filter['items.storeId'] = { $in: options.storeId ? [options.storeId] : allowedStoreIds };
  }
  if (options.status) filter.status = options.status;

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);
  const enriched = await withCustomer(orders);
  return {
    orders: toPlainLeanArray(enriched),
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
}

export async function getOrder(orderId: string, userId: string, role: string): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  await assertOrderAccess(order, userId, role);
  const [enriched] = await withCustomer([order.toObject()]);
  return toPlainLean(enriched);
}

export async function assertOrderAccess(order: IOrder, userId: string, role: string): Promise<void> {
  if (role === 'admin') return;
  if (role === 'customer' && order.userId.toString() === userId) return;
  if (role === 'store_manager') {
    const allowedStoreIds = await managerStoreIds(userId);
    if (order.items.some((item) => allowedStoreIds.includes(item.storeId.toString()))) return;
  }
  throw AppError.forbidden('You cannot access this order', 'ORDER_ACCESS_DENIED');
}

export async function cancelOrder(orderId: string, userId: string, role: string, reason?: string): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  await assertOrderAccess(order, userId, role);
  if (!CANCELLABLE_STATUSES.includes(order.status as typeof CANCELLABLE_STATUSES[number])) {
    throw AppError.conflict('Order can no longer be cancelled', 'ORDER_NOT_CANCELLABLE');
  }

  await withTransaction(async (session) => {
    await releaseOrderReservation(order, session);
    order.status = ORDER_STATUS.CANCELLED;
    order.cancelledAt = new Date();
    order.cancellationReason = reason;
    if (order.paymentStatus !== PAYMENT_STATUS.PAID) order.paymentStatus = PAYMENT_STATUS.CANCELLED;
    await order.save({ session });
  });
  if (order.paymentStatus !== PAYMENT_STATUS.PAID) {
    const cancelFields = { status: PAYMENT_STATUS.CANCELLED, failureReason: reason || 'Order cancelled' };
    await Promise.all([
      Transaction.updateMany({ orderId: order._id, status: { $ne: PAYMENT_STATUS.PAID } }, { $set: cancelFields }),
      Payment.updateMany({ orderId: order._id, status: { $ne: PAYMENT_STATUS.PAID } }, { $set: cancelFields }),
    ]);
  }
  return toPlain(order);
}

export async function updateOrderStatus(orderId: string, status: string, userId: string, role: string): Promise<Record<string, unknown>> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound('Order not found', 'ORDER_NOT_FOUND');
  await assertOrderAccess(order, userId, role);
  if (order.status === ORDER_STATUS.CANCELLED || order.status === ORDER_STATUS.DELIVERED) {
    throw AppError.conflict('Finalized orders cannot change status', 'ORDER_FINALIZED');
  }
  const isCod = order.paymentProvider === PAYMENT_PROVIDERS.COD;
  if (order.paymentStatus !== PAYMENT_STATUS.PAID && !isCod) {
    throw AppError.conflict('Payment must be completed before fulfillment', 'PAYMENT_PENDING');
  }

  await withTransaction(async (session) => {
    if (status === ORDER_STATUS.DELIVERED) {
      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId },
          { $inc: { stock: -item.quantity, reservedStock: -item.quantity, soldCount: item.quantity } },
          { session },
        );
      }
      order.deliveredAt = new Date();
      // Cash is collected at the door, so COD payment becomes paid upon delivery.
      if (isCod && order.paymentStatus !== PAYMENT_STATUS.PAID) {
        order.paymentStatus = PAYMENT_STATUS.PAID;
        order.paymentReference = order.paymentReference || `cod_cash_${order._id.toString()}`;
      }
    }
    order.status = status;
    await order.save({ session });
  });
  if (isCod && status === ORDER_STATUS.DELIVERED) {
    const paidFields = {
      status: PAYMENT_STATUS.PAID,
      verifiedAt: new Date(),
      providerTransactionId: order.paymentReference,
    };
    await Promise.all([
      Transaction.updateMany({ orderId: order._id, status: { $ne: PAYMENT_STATUS.PAID } }, { $set: paidFields }),
      Payment.updateMany({ orderId: order._id, status: { $ne: PAYMENT_STATUS.PAID } }, { $set: paidFields }),
    ]);
  }
  return toPlain(order);
}

export async function finalizePaidOrder(orderId: string): Promise<void> {
  const order = await Order.findById(orderId);
  if (!order || order.status !== ORDER_STATUS.PENDING) return;
  order.status = ORDER_STATUS.CONFIRMED;
  await order.save();
}

export function hasActiveOrders(orders: IOrder[]): boolean {
  return orders.some((order) => ACTIVE_ORDER_STATUSES.includes(order.status as typeof ACTIVE_ORDER_STATUSES[number]));
}

export function isStripeOrder(order: IOrder): boolean {
  return order.paymentProvider === PAYMENT_PROVIDERS.STRIPE;
}