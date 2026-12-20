import { z } from 'zod';
import { objectId } from './common.js';

export const paymentOrderParam = z.object({ params: z.object({ orderId: objectId }) });
export const paymentIdParam = z.object({ params: z.object({ paymentId: objectId }) });
