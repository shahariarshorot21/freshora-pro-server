import crypto from 'node:crypto';
import Stripe from 'stripe';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { PAYMENT_PROVIDERS, type PaymentProvider } from '../constants/index.js';
import { User } from '../models/User.js';
import type { IOrder } from '../interfaces/catalog.interface.js';
import { asPlainRecord } from './plain.js';

let stripeClient: Stripe | null = null;

function stripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw AppError.internal('Stripe is not configured', 'STRIPE_NOT_CONFIGURED');
  stripeClient ??= new Stripe(env.STRIPE_SECRET_KEY);
  return stripeClient;
}

export function sslCommerzBaseUrl(): string {
  return env.SSLCOMMERZ_IS_SANDBOX === 'true'
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

function isProviderConfigured(provider: PaymentProvider): boolean {
  if (provider === PAYMENT_PROVIDERS.STRIPE) return env.stripeConfigured;
  if (provider === PAYMENT_PROVIDERS.SSLCOMMERZ) return env.sslCommerzConfigured;
  return false;
}

export function getPaymentProvider(requested: PaymentProvider): PaymentProvider {
  // Cash on delivery never requires external gateway credentials.
  if (requested === PAYMENT_PROVIDERS.COD) return PAYMENT_PROVIDERS.COD;
  if (requested === PAYMENT_PROVIDERS.STRIPE && !env.stripeConfigured && !env.mockPaymentEnabled) {
    throw AppError.badRequest('Stripe payments are unavailable', 'STRIPE_UNAVAILABLE');
  }
  if (requested === PAYMENT_PROVIDERS.SSLCOMMERZ && !env.sslCommerzConfigured && !env.mockPaymentEnabled) {
    throw AppError.badRequest('SSLCommerz payments are unavailable', 'SSLCOMMERZ_UNAVAILABLE');
  }
  return requested;
}

export interface PaymentInitiation {
  checkoutUrl: string;
  reference: string;
  sessionId?: string;
  provider: PaymentProvider;
}

export async function initiatePayment(order: IOrder, provider: PaymentProvider): Promise<PaymentInitiation> {
  const clientBaseUrl = env.CLIENT_URL.split(',')[0].trim();

  if (provider === PAYMENT_PROVIDERS.COD) {
    const reference = `cod_${order._id.toString()}`;
    return {
      checkoutUrl: `${clientBaseUrl}/dashboard/customer/orders`,
      reference,
      provider,
    };
  }

  if (!isProviderConfigured(provider) && env.mockPaymentEnabled) {
    const sessionId = `mock_${provider}_${order._id.toString()}`;
    const checkoutUrl = `${clientBaseUrl}/payment/success?provider=${provider}&orderId=${order._id.toString()}&session_id=${sessionId}&mock=1`;
    return { checkoutUrl, reference: sessionId, sessionId, provider };
  }

  if (provider === PAYMENT_PROVIDERS.STRIPE) {
    const session = await stripe().checkout.sessions.create({
      mode: 'payment',
      client_reference_id: order.orderNumber,
      customer_email: undefined,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'bdt',
            unit_amount: Math.round(order.total * 100),
            product_data: { name: `FresHora order ${order.orderNumber}` },
          },
        },
      ],
      metadata: { orderId: order._id.toString(), orderNumber: order.orderNumber },
      success_url: `${env.STRIPE_SUCCESS_URL ?? `${clientBaseUrl}/payment/success`}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: env.STRIPE_CANCEL_URL ?? `${clientBaseUrl}/payment/cancel`,
    });
    if (!session.url) throw AppError.internal('Stripe checkout URL unavailable', 'STRIPE_URL_MISSING');
    return { checkoutUrl: session.url, reference: session.id, sessionId: session.id, provider };
  }

  const base = sslCommerzBaseUrl();
  const delivery = asPlainRecord(order.deliveryAddress);
  const customer = await User.findById(order.userId).select('name email').lean();
  const form: Record<string, string> = {
    store_id: env.SSLCOMMERZ_STORE_ID ?? '',
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD ?? '',
    total_amount: order.total.toFixed(2),
    currency: 'BDT',
    tran_id: order._id.toString(),
    success_url: env.SSLCOMMERZ_SUCCESS_URL ?? `${clientBaseUrl}/payment/success`,
    fail_url: env.SSLCOMMERZ_FAIL_URL ?? `${clientBaseUrl}/payment/fail`,
    cancel_url: env.SSLCOMMERZ_CANCEL_URL ?? `${clientBaseUrl}/payment/cancel`,
    ipn_url: `${env.SERVER_URL ?? `http://localhost:${env.PORT}`}/api/v1/payments/sslcommerz/ipn`,
    cus_name: customer?.name || String(delivery.fullName ?? 'Customer'),
    cus_email: String(delivery.email ?? customer?.email ?? 'customer@freshora.local'),
    cus_phone: order.contactPhone,
    cus_add1: String((order.deliveryAddress as Record<string, unknown>).line1 ?? ''),
    cus_city: String((order.deliveryAddress as Record<string, unknown>).city ?? ''),
    cus_country: String((order.deliveryAddress as Record<string, unknown>).country ?? 'Bangladesh'),
    shipping_method: 'COURIER',
    product_name: 'Grocery order',
    product_category: 'Grocery',
    product_profile: 'general',
  };
  const response = await fetch(`${base}/gwprocess/v4/api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  const rawPayload: unknown = await response.json();
  const body = asPlainRecord(rawPayload);
  const status = typeof body.status === 'string' ? body.status : '';
  const gatewayPageURL = typeof body.gatewayPageURL === 'string' ? body.gatewayPageURL : '';
  const failedreason = typeof body.failedreason === 'string' ? body.failedreason : '';
  if (!response.ok || status !== 'SUCCESS' || !gatewayPageURL) {
    throw AppError.badRequest(failedreason || 'SSLCommerz session failed', 'PAYMENT_INIT_FAILED');
  }
  return { checkoutUrl: gatewayPageURL, reference: order._id.toString(), provider };
}

export function verifyStripeWebhook(rawBody: Buffer, signature: string): Stripe.Event {
  if (!env.STRIPE_WEBHOOK_SECRET) throw AppError.internal('Stripe webhook secret is not configured', 'WEBHOOK_SECRET_MISSING');
  try {
    return stripe().webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    throw AppError.unauthorized('Invalid Stripe webhook signature', 'INVALID_SIGNATURE');
  }
}

export async function retrieveStripeSession(sessionId: string): Promise<Stripe.Checkout.Session> {
  return stripe().checkout.sessions.retrieve(sessionId);
}

function md5(value: string): string {
  return crypto.createHash('md5').update(value).digest('hex');
}

export function verifySslCommerzIpn(payload: Record<string, string>): boolean {
  const secret = env.SSLCOMMERZ_STORE_PASSWORD;
  if (!secret) throw AppError.internal('SSLCommerz is not configured', 'SSLCOMMERZ_NOT_CONFIGURED');
  const keyList = payload.verify_key;
  const signature = payload.verify_sign;
  if (!keyList || !signature) return false;

  const signedFields = keyList
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => [key, payload[key] ?? ''] as [string, string]);
  signedFields.push(['store_passwd', md5(secret)]);
  signedFields.sort(([left], [right]) => left.localeCompare(right));
  const expected = md5(signedFields.map(([key, value]) => `${key}=${value}`).join('&'));

  const expectedBuffer = Buffer.from(expected, 'hex');
  const providedBuffer = Buffer.from(signature.toLowerCase(), 'hex');
  return expectedBuffer.length === providedBuffer.length && crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

export async function validateSslCommerzTransaction(payload: Record<string, string>): Promise<Record<string, unknown>> {
  if (!env.sslCommerzConfigured) {
    throw AppError.internal('SSLCommerz is not configured', 'SSLCOMMERZ_NOT_CONFIGURED');
  }
  if (!payload.val_id) throw AppError.badRequest('Missing validation id', 'MISSING_VAL_ID');

  const params = new URLSearchParams({
    val_id: payload.val_id,
    store_id: env.SSLCOMMERZ_STORE_ID ?? '',
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD ?? '',
    format: 'json',
  });
  const response = await fetch(`${sslCommerzBaseUrl()}/validator/api/validationserverAPI.php?${params}`);
  const rawPayload: unknown = await response.json();
  const validation = asPlainRecord(rawPayload);
  if (!response.ok) {
    throw AppError.badRequest(
      typeof validation.err === 'string' ? validation.err : 'SSLCommerz validation failed',
      'PAYMENT_VALIDATION_FAILED',
    );
  }
  return validation;
}