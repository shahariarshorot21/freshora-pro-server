import { AppError } from '../errors/AppError.js';
import { ROLES, type Role } from '../constants/index.js';
import { Store } from '../models/Store.js';
import { User } from '../models/User.js';
import { getPagination, getSort, type PaginationOptions } from '../utils/pagination.js';
import { createSlug, uniqueSlug } from '../utils/slug.js';
import type { UploadedAsset } from '../utils/cloudinary.js';
import { deleteImage } from '../utils/cloudinary.js';
import { toPlain, toPlainArray, toPlainLean, toPlainLeanArray } from '../utils/toPlain.js';

interface StoreInput {
  name: string;
  slug?: string;
  description?: string;
  logoUrl?: string;
  coverImageUrl?: string;
  managerId?: string;
  address: Record<string, unknown>;
  contact: Record<string, unknown>;
  openingHours?: string;
  isActive?: boolean;
  isApproved?: boolean;
}

function assertManagerAccess(role: Role, userId: string, storeManagerId: string): void {
  if (role === ROLES.ADMIN) return;
  if (role !== ROLES.STORE_MANAGER || userId !== storeManagerId) {
    throw AppError.forbidden('You can only manage your own store', 'STORE_ACCESS_DENIED');
  }
}

export async function createStore(input: StoreInput, role: Role, userId: string): Promise<Record<string, unknown>> {
  const managerId = input.managerId ?? (role === ROLES.ADMIN ? undefined : userId);
  if (!managerId) throw AppError.badRequest('managerId is required for admin-created stores', 'MANAGER_REQUIRED');
  if (role !== ROLES.ADMIN && managerId !== userId) throw AppError.forbidden('Cannot create a store for another manager', 'MANAGER_MISMATCH');

  const manager = await User.findById(managerId);
  if (!manager) throw AppError.notFound('Store manager not found', 'MANAGER_NOT_FOUND');
  if (manager.role !== ROLES.STORE_MANAGER) throw AppError.badRequest('Selected user is not a store manager', 'INVALID_MANAGER_ROLE');

  const baseSlug = input.slug ? createSlug(input.slug) : createSlug(input.name);
  const store = await Store.create({
    ...input,
    slug: baseSlug,
    managerId: manager._id,
    logo: { url: input.logoUrl ?? '' },
    coverImage: { url: input.coverImageUrl ?? '' },
  });
  manager.managedStores.push(store._id);
  await manager.save();
  return toPlain(store);
}

export async function listStores(
  options: PaginationOptions & { search?: string; city?: string; isActive?: string },
): Promise<{ stores: Record<string, unknown>[]; meta: Record<string, number> }> {
  const { page, limit, skip } = getPagination(options);
  const filter: Record<string, unknown> = {};
  if (options.search) filter.$or = [
    { name: { $regex: options.search, $options: 'i' } },
    { description: { $regex: options.search, $options: 'i' } },
  ];
  if (options.city) filter['address.city'] = { $regex: options.city, $options: 'i' };
  if (options.isActive) filter.isActive = options.isActive === 'true';

  const [stores, total] = await Promise.all([
    Store.find(filter).sort(getSort(options, ['name', 'createdAt'], 'createdAt')).skip(skip).limit(limit),
    Store.countDocuments(filter),
  ]);
  return { stores: toPlainArray(stores), meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
}

export async function getStoreById(storeId: string): Promise<Record<string, unknown>> {
  const store = await Store.findById(storeId).lean();
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  return toPlainLean(store);
}

export async function updateStore(
  storeId: string,
  role: Role,
  userId: string,
  input: Partial<StoreInput>,
): Promise<Record<string, unknown>> {
  const store = await Store.findById(storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertManagerAccess(role, userId, store.managerId.toString());

  if (role !== ROLES.ADMIN) {
    delete input.managerId;
    delete input.isActive;
    delete input.isApproved;
  }

  if (input.slug || input.name) {
    const candidate = createSlug(input.slug ?? input.name ?? store.name);
    if (candidate !== store.slug && await Store.exists({ slug: candidate, _id: { $ne: store._id } })) {
      throw AppError.conflict('Slug is already in use', 'SLUG_EXISTS');
    }
    store.slug = candidate;
  }
  Object.assign(store, input);
  if (input.logoUrl) store.logo = { ...store.logo, url: input.logoUrl };
  if (input.coverImageUrl) store.coverImage = { ...store.coverImage, url: input.coverImageUrl };
  await store.save();
  return toPlain(store);
}

export async function assignStoreManager(storeId: string, managerId: string): Promise<Record<string, unknown>> {
  const store = await Store.findById(storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  const manager = await User.findById(managerId);
  if (!manager) throw AppError.notFound('Store manager not found', 'MANAGER_NOT_FOUND');
  if (manager.role !== ROLES.STORE_MANAGER) throw AppError.badRequest('Selected user is not a store manager', 'INVALID_MANAGER_ROLE');

  const previous = await User.findById(store.managerId);
  if (previous) {
    previous.managedStores = previous.managedStores.filter((id) => id.toString() !== storeId);
    await previous.save();
  }
  if (!manager.managedStores.some((id) => id.toString() === storeId)) manager.managedStores.push(store._id);
  await manager.save();
  store.managerId = manager._id;
  await store.save();
  return toPlain(store);
}

export async function setStoreActivation(
  storeId: string,
  input: { isActive: boolean; isApproved?: boolean },
): Promise<Record<string, unknown>> {
  const store = await Store.findById(storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  store.isActive = input.isActive;
  if (input.isApproved !== undefined) store.isApproved = input.isApproved;
  await store.save();
  return toPlain(store);
}

export async function deleteStore(storeId: string, role: Role, userId: string): Promise<void> {
  const store = await Store.findById(storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertManagerAccess(role, userId, store.managerId.toString());
  const manager = await User.findById(store.managerId);
  if (manager) {
    manager.managedStores = manager.managedStores.filter((id) => id.toString() !== storeId);
    await manager.save();
  }
  await store.deleteOne();
}

export async function attachStoreImage(
  storeId: string,
  field: 'logo' | 'coverImage',
  role: Role,
  userId: string,
  asset: UploadedAsset,
): Promise<Record<string, unknown>> {
  const store = await Store.findById(storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertManagerAccess(role, userId, store.managerId.toString());
  await deleteImage(store[field]?.publicId);
  store[field] = { url: asset.url, publicId: asset.publicId };
  await store.save();
  return toPlain(store);
}

export async function generateUniqueStoreSlug(value: string): Promise<string> {
  let candidate = uniqueSlug(value);
  while (await Store.exists({ slug: candidate })) candidate = uniqueSlug(value);
  return candidate;
}

export async function getMyStores(userId: string): Promise<Record<string, unknown>[]> {
  let stores = await Store.find({ managerId: userId }).sort({ createdAt: -1 }).lean();
  if (stores.length > 0) {
    return toPlainLeanArray(stores);
  }

  const manager = await User.findById(userId);
  if (!manager || manager.role !== ROLES.STORE_MANAGER) {
    return [];
  }

  const baseName = `${manager.name || 'Manager'} Store`;
  const slug = await generateUniqueStoreSlug(baseName);
  const created = await Store.create({
    name: baseName,
    slug,
    description: 'Auto-created store for manager.',
    managerId: manager._id,
    address: {
      line1: 'Not set',
      city: 'Dhaka',
      country: 'Bangladesh',
    },
    contact: {
      phone: '0000000000',
      email: manager.email,
    },
    isActive: true,
    isApproved: true,
  });

  if (!manager.managedStores.some((id) => id.toString() === created._id.toString())) {
    manager.managedStores.push(created._id);
    await manager.save();
  }

  stores = await Store.find({ managerId: userId }).sort({ createdAt: -1 }).lean();
  return toPlainLeanArray(stores);
}