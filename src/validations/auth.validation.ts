import { z } from 'zod';
import { ROLES } from '../constants/index.js';
import { addressSchema } from './common.js';

const PUBLIC_REGISTRATION_ROLES = [ROLES.CUSTOMER, ROLES.STORE_MANAGER] as const;

export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.email().toLowerCase().trim(),
    password: z.string().min(8).max(128),
    phone: z.string().trim().min(7).max(20).optional(),
    role: z.enum(PUBLIC_REGISTRATION_ROLES).optional(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.email().toLowerCase().trim(),
    password: z.string().min(1),
  }),
});

export const refreshSchema = z.object({
  body: z.object({ refreshToken: z.string().min(10) }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({ email: z.email().toLowerCase().trim() }),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().min(1),
    password: z.string().min(8).max(128),
  }),
});

export const googleSchema = z.object({
  body: z.object({ idToken: z.string().min(10) }),
});

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(7).max(20).optional(),
    avatarUrl: z.url().optional(),
  }),
});

export const addAddressSchema = z.object({ body: addressSchema });
export const updateAddressSchema = z.object({ params: z.object({ addressId: z.string().min(1) }), body: addressSchema.partial() });

export const createManagerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.email().toLowerCase().trim(),
    password: z.string().min(8).max(128),
    phone: z.string().trim().min(7).max(20).optional(),
  }),
});

export const adminUpdateUserSchema = z.object({
  params: z.object({ userId: z.string().regex(/^[a-fA-F0-9]{24}$/) }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    isActive: z.boolean().optional(),
    role: z.enum(Object.values(ROLES) as [string, ...string[]]).optional(),
  }),
});
