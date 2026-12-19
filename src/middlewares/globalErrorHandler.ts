import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { AppError } from '../errors/AppError.js';
import env from '../config/env.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));
}

export function globalErrorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  let normalized: AppError;

  if (error instanceof AppError) {
    normalized = error;
  } else if (error instanceof ZodError) {
    normalized = AppError.badRequest('Validation failed', 'VALIDATION_ERROR', error.issues);
  } else if (error instanceof mongoose.Error.ValidationError) {
    normalized = AppError.badRequest('Database validation failed', 'DB_VALIDATION_ERROR', error.errors);
  } else if (error instanceof mongoose.Error.CastError) {
    normalized = AppError.badRequest(`Invalid value for ${error.path}`, 'CAST_ERROR');
  } else if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: number }).code === 11000) {
    normalized = new AppError(409, 'Duplicate value', 'DUPLICATE_KEY', (error as { keyValue?: unknown }).keyValue);
  } else {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    normalized = new AppError(500, env.isProduction ? 'Internal server error' : message, 'INTERNAL_ERROR');
  }

  if (normalized.statusCode >= 500 && !env.isTest) {
    console.error(`[${normalized.code}]`, error);
  }

  res.status(normalized.statusCode).json({
    success: false,
    statusCode: normalized.statusCode,
    message: normalized.message,
    code: normalized.code,
    ...(normalized.details !== undefined ? { details: normalized.details } : {}),
    ...(!env.isProduction && error instanceof Error && normalized.statusCode >= 500 ? { stack: error.stack } : {}),
    data: null,
  });
}
