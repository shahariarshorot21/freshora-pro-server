import type { Types } from 'mongoose';
import type { Role } from '../constants/index.js';

export interface IAddress {
  _id?: Types.ObjectId;
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  isDefault?: boolean;
}

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  phone?: string;
  avatar?: { url: string; publicId?: string };
  image?: string;
  role: Role;
  googleId?: string;
  emailVerified: boolean;
  addresses: IAddress[];
  managedStores: Types.ObjectId[];
  isActive: boolean;
  refreshTokenHash?: string;
  createdAt: Date;
  updatedAt: Date;
}
