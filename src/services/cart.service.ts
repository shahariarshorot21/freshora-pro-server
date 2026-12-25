import type { ClientSession } from 'mongoose';
import { AppError } from '../errors/AppError.js';
import { Cart, type CartDocument } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { toPlain } from '../utils/toPlain.js';

export const DELIVERY_FEE = 50;

export async function getOrCreateCart(userId: string): Promise<CartDocument> {
  const existing = await Cart.findOne({ userId });
  if (existing) return existing;
  return Cart.create({ userId, items: [], subtotal: 0, deliveryFee: 0, total: 0 });
}

function recalculate(cart: CartDocument): void {
  cart.subtotal = Math.round(cart.items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
  cart.deliveryFee = cart.items.length ? DELIVERY_FEE : 0;
  cart.total = Math.round((cart.subtotal + cart.deliveryFee) * 100) / 100;
}

export async function getCart(userId: string): Promise<Record<string, unknown>> {
  return toPlain(await getOrCreateCart(userId));
}

export async function addToCart(userId: string, productId: string, quantity: number): Promise<Record<string, unknown>> {
  const product = await Product.findOne({ _id: productId, isActive: true, approvalStatus: 'approved' });
  if (!product) throw AppError.notFound('Product not available', 'PRODUCT_NOT_FOUND');
  const store = await Store.findOne({ _id: product.storeId, isActive: true, isApproved: true });
  if (!store) throw AppError.notFound('Store not available', 'STORE_NOT_FOUND');

  const available = product.stock - product.reservedStock;
  if (available < quantity) throw AppError.conflict(`Only ${Math.max(0, available)} units available`, 'INSUFFICIENT_STOCK');

  const cart = await getOrCreateCart(userId);
  const existing = cart.items.find((item) => item.productId.toString() === productId);
  const desired = (existing?.quantity ?? 0) + quantity;
  if (desired > available) throw AppError.conflict(`Only ${available} units available`, 'INSUFFICIENT_STOCK');

  const itemData = {
    productId: product._id,
    storeId: product.storeId,
    name: product.name,
    image: product.images[0]?.url,
    unitPrice: product.price,
    quantity: desired,
    lineTotal: Math.round(product.price * desired * 100) / 100,
  };
  if (existing) Object.assign(existing, itemData);
  else cart.items.push(itemData);
  recalculate(cart);
  await cart.save();
  return toPlain(cart);
}

export async function updateCartItem(userId: string, productId: string, quantity: number): Promise<Record<string, unknown>> {
  const cart = await getOrCreateCart(userId);
  const item = cart.items.find((entry) => entry.productId.toString() === productId);
  if (!item) throw AppError.notFound('Cart item not found', 'CART_ITEM_NOT_FOUND');
  const product = await Product.findById(productId);
  const available = product ? product.stock - product.reservedStock : 0;
  if (available < quantity) throw AppError.conflict(`Only ${Math.max(0, available)} units available`, 'INSUFFICIENT_STOCK');
  item.quantity = quantity;
  item.lineTotal = Math.round(item.unitPrice * quantity * 100) / 100;
  recalculate(cart);
  await cart.save();
  return toPlain(cart);
}

export async function adjustCartItem(userId: string, productId: string, delta: number): Promise<Record<string, unknown>> {
  if (!Number.isInteger(delta) || delta === 0) throw AppError.badRequest('Quantity delta must be a non-zero integer', 'INVALID_QUANTITY_DELTA');
  const cart = await getOrCreateCart(userId);
  const item = cart.items.find((entry) => entry.productId.toString() === productId);
  if (!item) throw AppError.notFound('Cart item not found', 'CART_ITEM_NOT_FOUND');
  const nextQuantity = item.quantity + delta;
  if (nextQuantity <= 0) return removeCartItem(userId, productId);
  return updateCartItem(userId, productId, nextQuantity);
}

export async function removeCartItem(userId: string, productId: string): Promise<Record<string, unknown>> {
  const cart = await getOrCreateCart(userId);
  cart.items = cart.items.filter((item) => item.productId.toString() !== productId);
  recalculate(cart);
  await cart.save();
  return toPlain(cart);
}

export async function clearCart(userId: string, session?: ClientSession): Promise<void> {
  await Cart.updateOne(
    { userId },
    { $set: { items: [], subtotal: 0, deliveryFee: 0, total: 0 } },
    { session },
  );
}

export async function clearCartForUser(userId: string): Promise<Record<string, unknown>> {
  await clearCart(userId);
  return getCart(userId);
}
