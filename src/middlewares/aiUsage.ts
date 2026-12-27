import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { AiUsage } from '../models/AiUsage.js';

const LIMIT_MESSAGE = 'Daily AI request limit reached. Please try again tomorrow.';

/**
 * Per-user daily AI request cap backed by MongoDB so limits survive restarts
 * and apply consistently across serverless instances.
 */
export async function enforceAiUsageLimit(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (env.geminiConfigured && req.user?.userId) {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const key = { userId: new Types.ObjectId(req.user.userId), day };

      const incremented = await AiUsage.updateOne(
        { ...key, requests: { $lt: env.AI_DAILY_REQUEST_LIMIT } },
        { $inc: { requests: 1 } },
      );
      if (incremented.matchedCount === 0) {
        const existing = await AiUsage.findOne(key).lean();
        if (existing) throw AppError.tooMany(LIMIT_MESSAGE, 'AI_DAILY_LIMIT_REACHED');
        try {
          await AiUsage.create({ ...key, requests: 1, expiresAt });
        } catch {
          throw AppError.tooMany(LIMIT_MESSAGE, 'AI_DAILY_LIMIT_REACHED');
        }
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}
