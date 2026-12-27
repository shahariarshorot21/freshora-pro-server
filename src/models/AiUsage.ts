import { Schema, model, type Types } from 'mongoose';

export interface IAiUsage {
  userId: Types.ObjectId;
  day: string;
  requests: number;
  expiresAt: Date;
}

const aiUsageSchema = new Schema<IAiUsage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true },
    requests: { type: Number, required: true, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

aiUsageSchema.index({ userId: 1, day: 1 }, { unique: true });
aiUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiUsage = model<IAiUsage>('AiUsage', aiUsageSchema);
