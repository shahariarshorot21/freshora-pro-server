import { z } from 'zod';
import { paginationQuery, phone, slug } from './common.js';

const storeBody = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slug.optional(),
  description: z.string().trim().max(1000).optional(),
  logoUrl: z.url().optional(),
  coverImageUrl: z.url().optional(),
  managerId: z.string().regex(/^[a-fA-F0-9]{24}$/).optional(),
  address: z.object({
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().min(1).max(30),
    country: z.string().trim().min(1).max(100),
  }),
  contact: z.object({ phone, email: z.email().optional() }),
  openingHours: z.string().trim().max(100).optional(),
  isActive: z.boolean().optional(),
  isApproved: z.boolean().optional(),
});

export const createStoreSchema = z.object({ body: storeBody });
export const updateStoreSchema = z.object({ body: storeBody.partial() });
export const managerAssignmentSchema = z.object({
  params: z.object({ storeId: z.string().regex(/^[a-fA-F0-9]{24}$/) }),
  body: z.object({ managerId: z.string().regex(/^[a-fA-F0-9]{24}$/) }),
});
export const storeActivationSchema = z.object({
  params: z.object({ storeId: z.string().regex(/^[a-fA-F0-9]{24}$/) }),
  body: z.object({ isActive: z.boolean(), isApproved: z.boolean().optional() }),
});
export const storeIdParam = z.object({ params: z.object({ storeId: z.string().regex(/^[a-fA-F0-9]{24}$/) }) });
export const listStoresSchema = z.object({
  query: paginationQuery.extend({
    search: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
    isActive: z.enum(['true', 'false']).optional(),
  }),
});
