import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../errors/AppError.js';
import { asPlainRecord } from '../utils/plain.js';

type RequestSource = 'body' | 'query' | 'params';
type ValidationResult =
  | { success: true; data: Record<string, unknown> }
  | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } };

const assignableSources: ReadonlySet<string> = new Set<RequestSource>(['body', 'query', 'params']);

export function validate(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.safeParse(req) as ValidationResult;
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        throw AppError.badRequest('Validation failed', 'VALIDATION_ERROR', details);
      }

      for (const [source, value] of Object.entries(parsed.data)) {
        if (assignableSources.has(source)) {
          Object.defineProperty(req, source, { value, writable: true, configurable: true });
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function pickSource(req: Request, source: RequestSource): Record<string, unknown> {
  return asPlainRecord(source === 'body' ? req.body : source === 'query' ? req.query : req.params);
}
