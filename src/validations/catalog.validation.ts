import { z } from 'zod';
import { money, objectId, paginationQuery, slug } from './common.js';

export const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    slug: slug.optional(),
    description: z.string().trim().max(500).optional(),
    imageUrl: z.url().optional(),
    parentId: objectId.optional(),
    isActive: z.boolean().optional(),
  }),
});

export const updateCategorySchema = z.object({
  params: z.object({ categoryId: objectId }),
  body: createCategorySchema.shape.body.partial(),
});

export const categoryIdParam = z.object({ params: z.object({ categoryId: objectId }) });

export const createProductSchema = z.object({
  body: z.object({
    storeId: objectId,
    categoryId: objectId,
    name: z.string().trim().min(2).max(150),
    slug: slug.optional(),
    description: z.string().trim().max(2000).optional(),
    sku: z.string().trim().min(2).max(50).toUpperCase(),
    imageUrls: z.array(z.url()).max(10).optional(),
    price: money.refine((v) => v > 0, 'Price must be greater than zero'),
    compareAtPrice: money.optional(),
    unit: z.string().trim().min(1).max(30).optional(),
    stock: z.number().int().nonnegative(),
    lowStockThreshold: z.number().int().nonnegative().optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    approvalStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
  }),
});

export const setProductApprovalSchema = z.object({
  params: z.object({ productId: objectId }),
  body: z.object({
    approvalStatus: z.enum(['pending', 'approved', 'rejected']),
  }),
});

export const updateProductSchema = z.object({
  params: z.object({ productId: objectId }),
  body: createProductSchema.shape.body.partial(),
});

export const productIdParam = z.object({ params: z.object({ productId: objectId }) });

export const productQuerySchema = z.object({
  query: paginationQuery.extend({
    search: z.string().trim().max(100).optional(),
    category: objectId.optional(),
    store: objectId.optional(),
    minPrice: z.coerce.number().nonnegative().optional(),
    maxPrice: z.coerce.number().nonnegative().optional(),
    isFeatured: z.enum(['true', 'false']).optional(),
    inStock: z.enum(['true', 'false']).optional(),
    onSale: z.enum(['true', 'false']).optional(),
    approvalStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
    scope: z.enum(['all', 'store']).optional(),
  }),
});
