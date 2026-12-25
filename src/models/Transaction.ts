import { Schema, model, type HydratedDocument } from 'mongoose';
import { PAYMENT_STATUS } from '../constants/index.js';
import type { ITransaction } from '../interfaces/catalog.interface.js';

const transactionSchema = new Schema<ITransaction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    provider: { type: String, required: true },
    providerTransactionId: { type: String, index: true },
    paymentIntentId: String,
    checkoutSessionId: String,
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'BDT' },
    status: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.PENDING, index: true },
    verifiedAt: Date,
    rawPayload: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

transactionSchema.index({ orderId: 1, provider: 1 }, { unique: true });
transactionSchema.index({ provider: 1, providerTransactionId: 1 }, { unique: true, sparse: true });
export type TransactionDocument = HydratedDocument<ITransaction>;
export const Transaction = model<ITransaction>('Transaction', transactionSchema);
