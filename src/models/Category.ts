import { Schema, model, type HydratedDocument } from 'mongoose';
import type { ICategory } from '../interfaces/catalog.interface.js';

const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, trim: true, maxlength: 500 },
    image: { url: { type: String, default: '' }, publicId: String },
    parentId: { type: Schema.Types.ObjectId, ref: 'Category' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type CategoryDocument = HydratedDocument<ICategory>;
export const Category = model<ICategory>('Category', categorySchema);
