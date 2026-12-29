import { AppError } from '../errors/AppError.js';
import { PRODUCT_APPROVAL_STATUS, ROLES, type ProductApprovalStatus, type Role } from '../constants/index.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { getPagination, getSort, type PaginationOptions } from '../utils/pagination.js';
import { createSlug } from '../utils/slug.js';
import { deleteImages, type UploadedAsset } from '../utils/cloudinary.js';
import { toPlain, toPlainArray, toPlainLean } from '../utils/toPlain.js';
import { getMyStores } from './store.service.js';

export interface ProductInput {
  storeId?: string;
  categoryId: string;
  name: string;
  slug?: string;
  description?: string;
  sku?: string;
  imageUrls?: string[];
  price: number;
  compareAtPrice?: number;
  unit?: string;
  stock?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  isFeatured?: boolean;
  approvalStatus?: ProductApprovalStatus;
}

export interface ProductQuery extends PaginationOptions {
  search?: string;
  category?: string;
  store?: string;
  minPrice?: number;
  maxPrice?: number;
  isFeatured?: string;
  inStock?: string;
  onSale?: string;
  approvalStatus?: string;
  scope?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertOwner(role: Role, userId: string, managerId: string, storeActive = true): void {
  if (role === ROLES.ADMIN) return;
  if (role !== ROLES.STORE_MANAGER || managerId !== userId) {
    throw AppError.forbidden('You can only manage products in your own store', 'PRODUCT_ACCESS_DENIED');
  }
  if (!storeActive) throw AppError.forbidden('This store is currently blocked', 'STORE_BLOCKED');
}

async function ensureReferences(storeId: string, categoryId: string): Promise<void> {
  if (!await Store.exists({ _id: storeId })) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  if (!await Category.exists({ _id: categoryId })) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
}

export async function createProduct(input: ProductInput, role: Role, userId: string): Promise<Record<string, unknown>> {
  let targetStoreId = input.storeId;
  if (!targetStoreId && role === ROLES.STORE_MANAGER) {
    const myStores = await getMyStores(userId);
    targetStoreId = String(myStores[0]?._id ?? '');
  }
  if (!targetStoreId) {
    throw AppError.badRequest('storeId is required', 'STORE_REQUIRED');
  }

  await ensureReferences(targetStoreId, input.categoryId);
  const store = await Store.findById(targetStoreId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString(), store.isActive !== false);

  const baseSlug = createSlug(input.slug ?? input.name);
  const slug = (await Product.exists({ storeId: targetStoreId, slug: baseSlug }))
    ? `${baseSlug}-${Date.now().toString(36)}`
    : baseSlug;
  const sku = (input.sku?.trim() || `PRD-${Date.now().toString(36).toUpperCase()}`).toUpperCase();
  if (await Product.exists({ sku })) throw AppError.conflict('SKU already exists', 'SKU_EXISTS');

  // Manager submissions always start pending; only an admin can approve a product.
  const approvalStatus = role === ROLES.ADMIN
    ? (input.approvalStatus ?? PRODUCT_APPROVAL_STATUS.APPROVED)
    : PRODUCT_APPROVAL_STATUS.PENDING;
  const product = await Product.create({
    ...input,
    storeId: targetStoreId,
    sku,
    slug,
    stock: input.stock ?? 50,
    approvalStatus,
    isFeatured: role === ROLES.ADMIN ? Boolean(input.isFeatured) : false,
    images: (input.imageUrls ?? []).map((url) => ({ url })),
    unit: input.unit ?? 'pcs',
  });
  return toPlain(product);
}

export async function listProducts(
  query: ProductQuery,
  role?: Role,
  userId?: string,
): Promise<{
  products: Record<string, unknown>[];
  meta: Record<string, number>;
}> {
  const { page, limit, skip } = getPagination(query);
  const filter: Record<string, unknown> = {};
  const isAdmin = role === ROLES.ADMIN;
  const isManager = role === ROLES.STORE_MANAGER;

  if (isAdmin && query.scope === 'all') {
    // Admin product management sees every product, including pending/rejected.
  } else if (isManager && query.scope === 'store') {
    if (!userId) throw AppError.unauthorized();
    const stores = await Store.find({ managerId: userId }).select('_id').lean();
    filter.storeId = { $in: stores.map((store) => store._id) };
  } else {
    // Public Shop and unauthenticated reads only show admin-approved, active products.
    filter.approvalStatus = PRODUCT_APPROVAL_STATUS.APPROVED;
    filter.isActive = true;
  }

  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  if (query.search?.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    const [categories, stores] = await Promise.all([
      Category.find({ name: regex }).select('_id').lean(),
      Store.find({ name: regex }).select('_id').lean(),
    ]);
    filter.$or = [
      { name: regex },
      { description: regex },
      { sku: regex },
      { categoryId: { $in: categories.map((item) => item._id) } },
      { storeId: { $in: stores.map((item) => item._id) } },
    ];
  }
  if (query.category) filter.categoryId = query.category;
  if (query.store) filter.storeId = query.store;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = {
      ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}),
    };
  }
  if (query.isFeatured) filter.isFeatured = query.isFeatured === 'true';
  if (query.onSale === 'true') {
    filter.$expr = { $gt: ['$compareAtPrice', '$price'] };
  }
  if (query.inStock) {
    const inStock = query.inStock === 'true';
    const stockExpr = inStock
      ? { $gt: [{ $subtract: ['$stock', '$reservedStock'] }, 0] }
      : { $lte: [{ $subtract: ['$stock', '$reservedStock'] }, 0] };
    // Preserve an existing onSale $expr by combining with $and.
    if (filter.$expr) {
      filter.$and = [{ $expr: filter.$expr }, { $expr: stockExpr }];
      delete filter.$expr;
    } else {
      filter.$expr = stockExpr;
    }
  }

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate('categoryId', 'name slug image')
      .populate('storeId', 'name slug')
      .sort(getSort(query, ['price', 'name', 'createdAt', 'soldCount'], 'createdAt'))
      .skip(skip)
      .limit(limit),
    Product.countDocuments(filter),
  ]);
  return {
    products: toPlainArray(products),
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
}

export async function getProduct(
  productId: string,
  role?: Role,
  userId?: string,
): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId)
    .populate('categoryId', 'name slug image')
    .populate('storeId', 'name slug')
    .lean();
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');

  const isAdmin = role === ROLES.ADMIN;
  const isManager = role === ROLES.STORE_MANAGER;
  if (!isAdmin) {
    if (product.approvalStatus !== PRODUCT_APPROVAL_STATUS.APPROVED || product.isActive === false) {
      if (!isManager || !userId) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
      const store = await Store.findById(product.storeId).lean();
      if (!store || store.managerId.toString() !== userId) {
        throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
      }
    }
  }
  return toPlainLean(product);
}

export async function updateProduct(productId: string, input: Partial<ProductInput>, role: Role, userId: string): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString(), store.isActive !== false);

  if (role !== ROLES.ADMIN && input.approvalStatus !== undefined) {
    throw AppError.forbidden('Only an admin can change approval status', 'APPROVAL_FORBIDDEN');
  }
  if (role !== ROLES.ADMIN && input.isFeatured !== undefined) {
    throw AppError.forbidden('Only an admin can feature products', 'FEATURE_FORBIDDEN');
  }
  if (input.storeId && input.storeId !== product.storeId.toString()) {
    const targetStore = await Store.findById(input.storeId);
    if (!targetStore) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
    assertOwner(role, userId, targetStore.managerId.toString(), targetStore.isActive !== false);
  }
  if (input.categoryId && !await Category.exists({ _id: input.categoryId })) {
    throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
  }
  if (input.sku && input.sku !== product.sku && await Product.exists({ sku: input.sku, _id: { $ne: product._id } })) {
    throw AppError.conflict('SKU already exists', 'SKU_EXISTS');
  }
  if (input.name || input.slug) {
    const slug = createSlug(input.slug ?? input.name ?? product.name);
    if (slug !== product.slug && await Product.exists({ storeId: product.storeId, slug, _id: { $ne: product._id } })) {
      throw AppError.conflict('Product slug exists in this store', 'PRODUCT_SLUG_EXISTS');
    }
    product.slug = slug;
  }
  Object.assign(product, input);
  if (input.imageUrls) {
    const existing = product.images as { url: string; publicId?: string }[];
    product.images = input.imageUrls.map((url) => ({
      url,
      publicId: existing.find((image) => image.url === url)?.publicId,
    }));
  }
  await product.save();
  return toPlain(product);
}

export async function setProductApprovalStatus(
  productId: string,
  approvalStatus: ProductApprovalStatus,
  role: Role,
  userId: string,
): Promise<Record<string, unknown>> {
  if (role !== ROLES.ADMIN) throw AppError.forbidden('Only an admin can approve or reject products', 'APPROVAL_FORBIDDEN');
  const updates: Partial<ProductInput> = { approvalStatus };
  if (approvalStatus === PRODUCT_APPROVAL_STATUS.APPROVED) {
    updates.isActive = true;
  }
  return updateProduct(productId, updates, role, userId);
}

export async function deleteProduct(productId: string, role: Role, userId: string): Promise<void> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString(), store.isActive !== false);
  await deleteImages(product.images.map((image) => image.publicId));
  await product.deleteOne();
}

export async function attachProductImages(productId: string, assets: UploadedAsset[], role: Role, userId: string): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString(), store.isActive !== false);
  product.images.push(...assets.map((asset) => ({ url: asset.url, publicId: asset.publicId })));
  await product.save();
  return toPlain(product);
}