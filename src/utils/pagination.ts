import { AppError } from '../errors/AppError.js';

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export function getPagination(options: PaginationOptions): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 10)));
  return { page, limit, skip: (page - 1) * limit };
}

export function getSort(options: PaginationOptions, allowed: string[], defaultField = 'createdAt'): Record<string, 1 | -1> {
  const field = options.sortBy && allowed.includes(options.sortBy) ? options.sortBy : defaultField;
  return { [field]: options.sortOrder === 'asc' ? 1 : -1 };
}

export function ensureObjectId(id: string, label = 'id'): void {
  if (!/^[a-fA-F0-9]{24}$/.test(id)) throw AppError.badRequest(`Invalid ${label}`, 'INVALID_ID');
}

export function parseMoney(value: unknown, label = 'amount'): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) throw AppError.badRequest(`Invalid ${label}`, 'INVALID_AMOUNT');
  return Math.round(amount * 100) / 100;
}
