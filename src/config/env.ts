import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const urlListSchema = z.string().min(1)
  .refine((value) => value.split(',').every((part) => {
    try {
      new URL(part.trim());
      return true;
    } catch {
      return false;
    }
  }), 'Must be a comma-separated list of valid URLs');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(9000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters').optional(),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BETTER_AUTH_SECRET: z.string().min(16).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default('freshora'),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_SUCCESS_URL: z.string().url().optional(),
  STRIPE_CANCEL_URL: z.string().url().optional(),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_IS_SANDBOX: z.enum(['true', 'false']).default('true'),
  SSLCOMMERZ_SUCCESS_URL: z.string().url().optional(),
  SSLCOMMERZ_FAIL_URL: z.string().url().optional(),
  SSLCOMMERZ_CANCEL_URL: z.string().url().optional(),
  ALLOW_MOCK_PAYMENT: z.enum(['true', 'false']).default('false'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().positive().default(30),
  MAIL_API_URL: z.string().url().optional(),
  MAIL_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  CLIENT_URL: urlListSchema.default(`${process.env.CLIENT_URL}`),
  SERVER_URL: z.string().url().optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid environment configuration:\n${issues}`);
}

const env = parsed.data;

export default {
  ...env,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  betterAuthSecret: env.BETTER_AUTH_SECRET ?? env.JWT_ACCESS_SECRET,
  betterAuthUrl: env.BETTER_AUTH_URL ?? env.SERVER_URL ?? `http://localhost:${env.PORT}`,
  cloudinaryConfigured: Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET
  ),
  stripeConfigured: Boolean(env.STRIPE_SECRET_KEY),
  sslCommerzConfigured: Boolean(
    env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD
  ),
  mockPaymentEnabled: env.NODE_ENV !== 'production' && env.ALLOW_MOCK_PAYMENT === 'true',
  googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID),
  geminiConfigured: Boolean(env.GEMINI_API_KEY),
  mailConfigured: Boolean(env.MAIL_API_KEY && env.MAIL_FROM),
};