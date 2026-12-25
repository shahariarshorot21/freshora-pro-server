import { Schema, model, type HydratedDocument } from 'mongoose';
import { PRODUCT_APPROVAL_STATUS } from '../constants/index.js';
import type { IProduct } from '../interfaces/catalog.interface.js';

const imageSchema = new Schema(
  { url: { type: String, required: true }, publicId: { type: String } },
  { _id: false },
);

const productSchema = new Schema<IProduct>(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    slug: { type: String, required: true, lowercase: true, trim: true, index: true },
    description: { type: String, trim: true, maxlength: 2000 },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    images: { type: [imageSchema], default: [] },
    price: { type: Number, required: true, min: 0 },
    compareAtPrice: { type: Number, min: 0 },
    unit: { type: String, required: true, trim: true, default: 'pcs' },
    stock: { type: Number, required: true, min: 0, default: 0 },
    reservedStock: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    approvalStatus: {
      type: String,
      enum: Object.values(PRODUCT_APPROVAL_STATUS),
      default: PRODUCT_APPROVAL_STATUS.APPROVED,
      required: true,
      index: true,
    },
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    soldCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

productSchema.index({ name: 'text', description: 'text', sku: 'text' });
productSchema.index({ storeId: 1, categoryId: 1, isActive: 1, approvalStatus: 1 });
productSchema.index({ price: 1 });

export type ProductDocument = HydratedDocument<IProduct>;
export const Product = model<IProduct>('Product', productSchema);
