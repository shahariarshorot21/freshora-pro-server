import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { AppError } from '../errors/AppError.js';

function pickSource(req: Request, source: string): unknown {
  if (source === 'body') return req.body;
  if (source === 'query') return req.query;
  if (source === 'params') return req.params;
  if (source === 'headers') return req.headers;
  return req;
}

export function validate(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.safeParse(req) as { success: true; data: Record<string, unknown> } | { success: false; error: ZodError };
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        throw AppError.badRequest('Validation failed', 'VALIDATION_ERROR', details);
      }
      for (const [source, value] of Object.entries(parsed.data)) {
        if (source === 'body' || source === 'query' || source === 'params') {
          Object.defineProperty(req, source === 'params' ? 'params' : source, { value, writable: true, configurable: true });
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export { pickSource };
