import type { Types } from 'mongoose';
import type { ProductApprovalStatus } from '../constants/index.js';

export interface ICategory {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  image?: { url: string; publicId?: string };
  parentId?: Types.ObjectId;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IProduct {
  _id: Types.ObjectId;
  storeId: Types.ObjectId;
  categoryId: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  sku: string;
  images: Array<{ url: string; publicId?: string }>;
  price: number;
  compareAtPrice?: number;
  unit: string;
  stock: number;
  reservedStock: number;
  lowStockThreshold: number;
  isActive: boolean;
  isFeatured: boolean;
  approvalStatus: ProductApprovalStatus;
  ratingAverage: number;
  ratingCount: number;
  soldCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICartItem {
  productId: Types.ObjectId;
  storeId: Types.ObjectId;
  name: string;
  image?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface ICart {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  items: ICartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IOrderItem {
  productId: Types.ObjectId;
  storeId: Types.ObjectId;
  name: string;
  image?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface IOrder {
  _id: Types.ObjectId;
  orderNumber: string;
  userId: Types.ObjectId;
  items: IOrderItem[];
  deliveryAddress: Record<string, unknown>;
  contactPhone: string;
  note?: string;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  currency: string;
  status: string;
  paymentStatus: string;
  paymentProvider?: string;
  paymentReference?: string;
  checkoutSessionId?: string;
  placedAt: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPayment {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  orderId: Types.ObjectId;
  provider: string;
  providerTransactionId?: string;
  paymentIntentId?: string;
  checkoutSessionId?: string;
  amount: number;
  currency: string;
  status: string;
  failureReason?: string;
  verifiedAt?: Date;
  rawPayload?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ITransaction {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  orderId: Types.ObjectId;
  provider: string;
  providerTransactionId?: string;
  paymentIntentId?: string;
  checkoutSessionId?: string;
  amount: number;
  currency: string;
  status: string;
  verifiedAt?: Date;
  rawPayload?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}
