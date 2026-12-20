import { Schema, model, type HydratedDocument } from 'mongoose';
import { PAYMENT_STATUS } from '../constants/index.js';
import type { IPayment } from '../interfaces/catalog.interface.js';

const paymentSchema = new Schema<IPayment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    provider: { type: String, required: true, index: true },
    providerTransactionId: { type: String, index: true },
    paymentIntentId: { type: String, index: true },
    checkoutSessionId: { type: String, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'BDT', uppercase: true, trim: true },
    status: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.PENDING, index: true },
    failureReason: { type: String, trim: true },
    verifiedAt: Date,
    rawPayload: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

paymentSchema.index({ orderId: 1, provider: 1 }, { unique: true });
paymentSchema.index({ provider: 1, providerTransactionId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ checkoutSessionId: 1 }, { unique: true, sparse: true });

export type PaymentDocument = HydratedDocument<IPayment>;
export const Payment = model<IPayment>('Payment', paymentSchema);
