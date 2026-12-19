import type { Response } from 'express';
import { buildResponse, type ApiMeta } from './apiResponse.js';

export function sendResponse<T>(
  res: Response,
  options: { statusCode: number; message: string; data?: T; meta?: ApiMeta },
): Response {
  const payload = buildResponse(options.statusCode, options.message, options.data ?? null, options.meta);
  return res.status(options.statusCode).json(payload);
}
