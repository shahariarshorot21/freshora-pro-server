import { Schema, model, type HydratedDocument } from 'mongoose';
import type { IStore } from '../interfaces/store.interface.js';

const storeSchema = new Schema<IStore>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, trim: true, maxlength: 1000 },
    logo: { url: { type: String, default: '' }, publicId: String },
    coverImage: { url: { type: String, default: '' }, publicId: String },
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    address: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, trim: true },
      postalCode: { type: String, required: true, trim: true },
      country: { type: String, required: true, trim: true },
    },
    contact: { phone: { type: String, required: true, trim: true }, email: { type: String, trim: true } },
    openingHours: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    isApproved: { type: Boolean, default: true },
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

export type StoreDocument = HydratedDocument<IStore>;
export const Store = model<IStore>('Store', storeSchema);
