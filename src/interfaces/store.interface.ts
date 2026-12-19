import type { Types } from 'mongoose';

export interface IStore {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  logo?: { url: string; publicId?: string };
  coverImage?: { url: string; publicId?: string };
  managerId: Types.ObjectId;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state?: string;
    postalCode: string;
    country: string;
  };
  contact: { phone: string; email?: string };
  openingHours?: string;
  isActive: boolean;
  isApproved: boolean;
  ratingAverage: number;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
}
