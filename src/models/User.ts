import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { ROLES } from '../constants/index.js';
import type { IAddress, IUser } from '../interfaces/user.interface.js';

const addressSchema = new Schema<IAddress>(
  {
    label: { type: String, trim: true, maxlength: 50 },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, trim: true },
    postalCode: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true },
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, select: false },
    phone: { type: String, trim: true },
    avatar: {
      url: { type: String, default: '' },
      publicId: { type: String },
    },
    image: { type: String, trim: true },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.CUSTOMER, index: true },
    googleId: { type: String, index: true, sparse: true },
    emailVerified: { type: Boolean, default: false },
    addresses: { type: [addressSchema], default: [], select: false },
    managedStores: [{ type: Schema.Types.ObjectId, ref: 'Store' }],
    isActive: { type: Boolean, default: true },
    refreshTokenHash: { type: String, select: false },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export type UserDocument = HydratedDocument<IUser>;
export type UserId = Types.ObjectId;

export const User = model<IUser>('User', userSchema);
