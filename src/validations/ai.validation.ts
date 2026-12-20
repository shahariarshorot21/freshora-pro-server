import { z } from 'zod';
import { objectId } from './common.js';

export const aiQuerySchema = z.object({
  body: z.object({
    message: z.string().trim().min(2).max(1000),
    conversation: z.array(z.object({ role: z.enum(['user', 'model']), text: z.string().max(2000) })).max(20).optional(),
    storeId: objectId.optional(),
    categoryId: objectId.optional(),
  }),
});

export const aiRecommendationSchema = z.object({
  body: z.object({
    productName: z.string().trim().max(120).optional(),
    categoryId: objectId.optional(),
    storeId: objectId.optional(),
    budget: z.number().positive().max(1_000_000).optional(),
    limit: z.number().int().positive().max(50).optional(),
  }).refine((value) => Object.keys(value).length > 0, 'Provide at least one recommendation filter'),
});

export const aiMealPlanSchema = z.object({
  body: z.object({
    householdSize: z.number().int().positive().max(20),
    days: z.number().int().positive().max(14),
    dietaryPreference: z.string().trim().max(120).optional(),
    storeId: objectId.optional(),
  }),
});

export const aiUnitExplanationSchema = z.object({
  body: z.object({
    productName: z.string().trim().min(2).max(120),
    quantity: z.number().positive().max(1000),
    unit: z.string().trim().min(1).max(40),
  }),
});
