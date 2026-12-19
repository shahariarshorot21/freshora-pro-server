import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { PAYMENT_STATUS } from '../constants/index.js';
import * as cartService from '../services/cart.service.js';
import * as orderService from '../services/order.service.js';
import * as paymentService from '../services/payment.service.js';
import { sendResponse } from '../utils/sendResponse.js';

function actor(req: Request): { userId: string; role: string } {
  if (!req.user) throw AppError.unauthorized();
  return { userId: req.user.userId, role: req.user.role };
}

export async function getCart(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Cart retrieved', data: await cartService.getCart(actor(req).userId) });
}

export async function addToCart(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Item added to cart',
    data: await cartService.addToCart(actor(req).userId, String(req.body.productId), req.body.quantity),
  });
}

export async function updateCartItem(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Cart item updated',
    data: await cartService.updateCartItem(actor(req).userId, String(req.params.productId), req.body.quantity),
  });
}

export async function removeCartItem(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Cart item removed',
    data: await cartService.removeCartItem(actor(req).userId, String(req.params.productId)),
  });
}

export async function checkout(req: Request, res: Response): Promise<void> {
  const result = await orderService.checkout(actor(req).userId, req.body);
  sendResponse(res, { statusCode: 201, message: 'Order created; proceed to payment', data: result });
}

export async function listOrders(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  const result = await orderService.listOrders(userId, role, req.query);
  sendResponse(res, { statusCode: 200, message: 'Orders retrieved', data: result.orders, meta: result.meta });
}

export async function getOrder(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Order retrieved',
    data: await orderService.getOrder(String(req.params.orderId), userId, role),
  });
}

export async function cancelOrder(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Order cancelled',
    data: await orderService.cancelOrder(String(req.params.orderId), userId, role, req.body.reason),
  });
}

export async function updateStatus(req: Request, res: Response): Promise<void> {
  const { userId, role } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Order status updated',
    data: await orderService.updateOrderStatus(String(req.params.orderId), req.body.status, userId, role),
  });
}

export async function listTransactions(req: Request, res: Response): Promise<void> {
  const data = await paymentService.listTransactions(actor(req).userId);
  sendResponse(res, { statusCode: 200, message: 'Transactions retrieved', data });
}

export async function verifyStripeSession(req: Request, res: Response): Promise<void> {
  const data = await paymentService.verifyStripeCheckout(String(req.body.sessionId ?? req.query.session_id ?? ''));
  sendResponse(res, { statusCode: 200, message: 'Payment verified', data });
}

export async function paymentSuccess(req: Request, res: Response): Promise<void> {
  const orderId = String(req.params.orderId ?? req.body.orderId ?? req.query.tran_id ?? '');
  const status = String(req.query.status ?? req.body.status ?? PAYMENT_STATUS.PAID);
  const data = await paymentService.markPayment(orderId, status === 'VALID' || status === PAYMENT_STATUS.PAID ? PAYMENT_STATUS.PAID : status, {
    providerTransactionId: String(req.query.tran_id ?? req.body.tran_id ?? ''),
    checkoutSessionId: String(req.query.session_id ?? req.body.session_id ?? ''),
    rawPayload: { ...req.query, ...req.body },
  });
  sendResponse(res, { statusCode: 200, message: 'Payment callback processed', data });
}

export async function paymentFail(req: Request, res: Response): Promise<void> {
  const orderId = String(req.params.orderId ?? req.body.orderId ?? req.query.tran_id ?? '');
  const data = await paymentService.markPayment(orderId, PAYMENT_STATUS.FAILED, {
    providerTransactionId: String(req.query.tran_id ?? req.body.tran_id ?? ''),
    rawPayload: { ...req.query, ...req.body },
  });
  sendResponse(res, { statusCode: 200, message: 'Payment failure recorded', data });
}

export async function paymentCancel(req: Request, res: Response): Promise<void> {
  const orderId = String(req.params.orderId ?? req.body.orderId ?? req.query.tran_id ?? '');
  const data = await paymentService.markPayment(orderId, PAYMENT_STATUS.CANCELLED, {
    providerTransactionId: String(req.query.tran_id ?? req.body.tran_id ?? ''),
    rawPayload: { ...req.query, ...req.body },
  });
  sendResponse(res, { statusCode: 200, message: 'Payment cancellation recorded', data });
}

