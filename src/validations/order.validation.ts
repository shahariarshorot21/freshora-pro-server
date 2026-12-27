import { z } from 'zod';
import { addressSchema, objectId } from './common.js';

export const addToCartSchema = z.object({
  body: z.object({
    productId: objectId,
    quantity: z.number().int().positive().max(100),
  }),
});

export const updateCartItemSchema = z.object({
  params: z.object({ productId: objectId }),
  body: z.object({ quantity: z.number().int().positive().max(100) }),
});

export const cartQuantityDeltaSchema = z.object({
  params: z.object({ productId: objectId }),
  body: z.object({ quantity: z.number().int().positive().max(100).optional() }).optional(),
});

export const checkoutSchema = z.object({
  body: z.object({
    deliveryAddress: addressSchema,
    contactPhone: z.string().trim().min(7).max(20).optional(),
    note: z.string().trim().max(500).optional(),
    paymentProvider: z.enum(['cod', 'stripe', 'sslcommerz']),
    productIds: z.array(objectId).min(1).max(100).optional(),
  }),
});

export const orderIdParam = z.object({ params: z.object({ orderId: objectId }) });

export const cancelOrderSchema = z.object({
  params: z.object({ orderId: objectId }),
  body: z.object({ reason: z.string().trim().max(300).optional() }),
});

export const updateOrderStatusSchema = z.object({
  params: z.object({ orderId: objectId }),
  body: z.object({
    status: z.enum(['confirmed', 'processing', 'ready_for_delivery', 'out_for_delivery', 'delivered', 'preparing']),
  }),
});

export const orderQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    status: z.string().trim().max(40).optional(),
    storeId: objectId.optional(),
  }),
});
