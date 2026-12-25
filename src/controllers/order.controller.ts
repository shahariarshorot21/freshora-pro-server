import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import env from '../config/env.js';
import { PAYMENT_STATUS, type PaymentStatus } from '../constants/index.js';
import { Order } from '../models/Order.js';
import * as cartService from '../services/cart.service.js';
import * as orderService from '../services/order.service.js';
import * as paymentService from '../services/payment.service.js';
import { verifySslCommerzIpn } from '../utils/payment.js';
import { sendResponse } from '../utils/sendResponse.js';

function actor(req: Request): { userId: string; role: string } {
  if (!req.user) throw AppError.unauthorized();
  return { userId: req.user.userId, role: req.user.role };
}

function callbackPayload(req: Request): Record<string, string> {
  return Object.fromEntries(
    Object.entries({ ...req.query, ...req.body }).map(([key, value]) => [key, String(value)]),
  );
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

export async function incrementCartItem(req: Request, res: Response): Promise<void> {
  const delta = typeof req.body?.quantity === 'number' ? req.body.quantity : 1;
  sendResponse(res, {
    statusCode: 200,
    message: 'Cart item quantity increased',
    data: await cartService.adjustCartItem(actor(req).userId, String(req.params.productId), delta),
  });
}

export async function decrementCartItem(req: Request, res: Response): Promise<void> {
  const delta = typeof req.body?.quantity === 'number' ? req.body.quantity : 1;
  sendResponse(res, {
    statusCode: 200,
    message: 'Cart item quantity decreased',
    data: await cartService.adjustCartItem(actor(req).userId, String(req.params.productId), -delta),
  });
}

export async function clearCart(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Cart cleared',
    data: await cartService.clearCartForUser(actor(req).userId),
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

/**
 * Local development callback for orders created through ALLOW_MOCK_PAYMENT.
 * Never active in production and validates the exact checkout session id.
 */
async function handleMockCallback(
  payload: Record<string, string>,
  status: PaymentStatus,
): Promise<Record<string, unknown> | null> {
  if (payload.mock !== '1' || !env.mockPaymentEnabled) return null;
  const orderId = payload.orderId;
  if (!orderId || !/^[a-fA-F0-9]{24}$/.test(orderId)) {
    throw AppError.badRequest('Invalid mock order id', 'INVALID_ORDER_ID');
  }
  const order = await Order.findById(orderId);
  if (!order || !order.checkoutSessionId || order.checkoutSessionId !== payload.session_id) {
    throw AppError.badRequest('Invalid mock payment session', 'INVALID_SESSION');
  }
  return paymentService.markPayment(orderId, status, {
    checkoutSessionId: order.checkoutSessionId,
    providerTransactionId: order.checkoutSessionId,
    failureReason: status === PAYMENT_STATUS.PAID ? undefined : `Mock payment ${status}`,
  });
}

export async function paymentSuccess(req: Request, res: Response): Promise<void> {
  const payload = callbackPayload(req);

  const mockResult = await handleMockCallback(payload, PAYMENT_STATUS.PAID);
  if (mockResult) {
    sendResponse(res, { statusCode: 200, message: 'Mock payment verified', data: mockResult });
    return;
  }

  if (payload.session_id) {
    const data = await paymentService.verifyStripeCheckout(payload.session_id);
    sendResponse(res, { statusCode: 200, message: 'Payment verified by Stripe', data });
    return;
  }

  if (payload.verify_sign) {
    const data = await paymentService.verifySslCommerzPayment(payload);
    sendResponse(res, { statusCode: 200, message: 'Payment verified by SSLCommerz', data });
    return;
  }

  throw AppError.badRequest('Payment success callbacks require a Stripe session or a verified SSLCommerz payload', 'UNVERIFIED_CALLBACK');
}

async function recordProviderStatus(
  req: Request,
  res: Response,
  status: typeof PAYMENT_STATUS.FAILED | typeof PAYMENT_STATUS.CANCELLED,
  message: string,
): Promise<void> {
  const payload = callbackPayload(req);
  const mockResult = await handleMockCallback(payload, status);
  if (mockResult) {
    sendResponse(res, { statusCode: 200, message: `Mock payment ${status} recorded`, data: mockResult });
    return;
  }
  let data: Record<string, unknown>;

  if (payload.session_id) {
    data = await paymentService.verifyStripeUnpaidSession(payload.session_id, status);
  } else if (payload.verify_sign) {
    if (!verifySslCommerzIpn(payload)) {
      throw AppError.unauthorized('Invalid SSLCommerz verification signature', 'INVALID_IPN');
    }
    if (status === PAYMENT_STATUS.FAILED && payload.status === 'VALID') {
      data = await paymentService.verifySslCommerzPayment(payload);
      sendResponse(res, { statusCode: 200, message: 'Payment verified by SSLCommerz', data });
      return;
    }
    const orderId = payload.tran_id;
    if (!orderId) throw AppError.badRequest('Missing transaction id', 'MISSING_TRAN_ID');
    data = await paymentService.markPayment(orderId, status, {
      providerTransactionId: payload.bank_tran_id ?? payload.tran_id,
      rawPayload: payload,
    });
  } else {
    throw AppError.badRequest('Payment status callbacks require a Stripe session or a verified SSLCommerz payload', 'UNVERIFIED_CALLBACK');
  }

  sendResponse(res, { statusCode: 200, message, data });
}

export async function paymentFail(req: Request, res: Response): Promise<void> {
  await recordProviderStatus(req, res, PAYMENT_STATUS.FAILED, 'Payment failure recorded');
}

export async function paymentCancel(req: Request, res: Response): Promise<void> {
  await recordProviderStatus(req, res, PAYMENT_STATUS.CANCELLED, 'Payment cancellation recorded');
}
