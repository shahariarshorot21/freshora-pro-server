import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { ROLES, type Role } from '../constants/index.js';
import { User } from '../models/User.js';

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw AppError.unauthorized('Bearer token required', 'NO_TOKEN');
    req.user = verifyAccessToken(header.slice(7));
    next();
  } catch (error) {
    next(error);
  }
}

export function authorize(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (!req.user) throw AppError.unauthorized();
      if (!roles.includes(req.user.role)) throw AppError.forbidden('Insufficient permissions', 'FORBIDDEN');
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const isAdmin = authorize(ROLES.ADMIN);
export const isStoreManager = authorize(ROLES.STORE_MANAGER);
export const isCustomer = authorize(ROLES.CUSTOMER);
export const isAdminOrManager = authorize(ROLES.ADMIN, ROLES.STORE_MANAGER);

export async function requireActiveUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const user = await User.findById(req.user.userId).select('isActive').lean();
    if (!user || !user.isActive) throw AppError.unauthorized('Account is inactive', 'INACTIVE_ACCOUNT');
    next();
  } catch (error) {
    next(error);
  }
}
