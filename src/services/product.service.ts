import { AppError } from '../errors/AppError.js';
import { ROLES, type Role } from '../constants/index.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { Store } from '../models/Store.js';
import { getPagination, getSort, type PaginationOptions } from '../utils/pagination.js';
import { createSlug } from '../utils/slug.js';
import { deleteImages, type UploadedAsset } from '../utils/cloudinary.js';
import { toPlain, toPlainArray, toPlainLean } from '../utils/toPlain.js';

export interface ProductInput {
  storeId: string;
  categoryId: string;
  name: string;
  slug?: string;
  description?: string;
  sku: string;
  imageUrls?: string[];
  price: number;
  compareAtPrice?: number;
  unit?: string;
  stock: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  isFeatured?: boolean;
}

export interface ProductQuery extends PaginationOptions {
  search?: string;
  category?: string;
  store?: string;
  minPrice?: number;
  maxPrice?: number;
  isFeatured?: string;
  inStock?: string;
}

function assertOwner(role: Role, userId: string, managerId: string): void {
  if (role === ROLES.ADMIN) return;
  if (role !== ROLES.STORE_MANAGER || managerId !== userId) {
    throw AppError.forbidden('You can only manage products in your own store', 'PRODUCT_ACCESS_DENIED');
  }
}

async function ensureReferences(storeId: string, categoryId: string): Promise<void> {
  if (!await Store.exists({ _id: storeId })) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  if (!await Category.exists({ _id: categoryId })) throw AppError.notFound('Category not found', 'CATEGORY_NOT_FOUND');
}

export async function createProduct(input: ProductInput, role: Role, userId: string): Promise<Record<string, unknown>> {
  await ensureReferences(input.storeId, input.categoryId);
  const store = await Store.findById(input.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString());

  const slug = createSlug(input.slug ?? input.name);
  if (await Product.exists({ storeId: input.storeId, slug })) throw AppError.conflict('Product slug exists in this store', 'PRODUCT_SLUG_EXISTS');
  const product = await Product.create({
    ...input,
    slug,
    images: (input.imageUrls ?? []).map((url) => ({ url })),
    unit: input.unit ?? 'pcs',
  });
  return toPlain(product);
}

export async function listProducts(query: ProductQuery): Promise<{
  products: Record<string, unknown>[];
  meta: Record<string, number>;
}> {
  const { page, limit, skip } = getPagination(query);
  const filter: Record<string, unknown> = { isActive: true };
  if (query.search) filter.$text = { $search: query.search };
  if (query.category) filter.categoryId = query.category;
  if (query.store) filter.storeId = query.store;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = {
      ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}),
    };
  }
  if (query.isFeatured) filter.isFeatured = query.isFeatured === 'true';
  if (query.inStock) {
    const inStock = query.inStock === 'true';
    filter.$expr = inStock ? { $gt: [{ $subtract: ['$stock', '$reservedStock'] }, 0] } : { $lte: [{ $subtract: ['$stock', '$reservedStock'] }, 0] };
  }

  const [products, total] = await Promise.all([
    Product.find(filter).sort(getSort(query, ['price', 'name', 'createdAt', 'soldCount'], 'createdAt')).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  return {
    products: toPlainArray(products),
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
}

export async function getProduct(productId: string): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId).lean();
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  return toPlainLean(product);
}

export async function updateProduct(productId: string, input: Partial<ProductInput>, role: Role, userId: string): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString());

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
  if (input.imageUrls) product.images = input.imageUrls.map((url) => ({ url }));
  await product.save();
  return toPlain(product);
}

export async function deleteProduct(productId: string, role: Role, userId: string): Promise<void> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString());
  await deleteImages(product.images.map((image) => image.publicId));
  await product.deleteOne();
}

export async function attachProductImages(productId: string, assets: UploadedAsset[], role: Role, userId: string): Promise<Record<string, unknown>> {
  const product = await Product.findById(productId);
  if (!product) throw AppError.notFound('Product not found', 'PRODUCT_NOT_FOUND');
  const store = await Store.findById(product.storeId);
  if (!store) throw AppError.notFound('Store not found', 'STORE_NOT_FOUND');
  assertOwner(role, userId, store.managerId.toString());
  product.images.push(...assets.map((asset) => ({ url: asset.url, publicId: asset.publicId })));
  await product.save();
  return toPlain(product);
}
