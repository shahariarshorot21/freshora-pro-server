import type { NextFunction, Request, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { ROLES, type Role } from '../constants/index.js';
import { getBetterAuth } from '../config/betterAuth.js';
import { User } from '../models/User.js';

const VALID_ROLES: Role[] = [ROLES.ADMIN, ROLES.STORE_MANAGER, ROLES.CUSTOMER];

function assertRole(value: unknown): Role {
  return VALID_ROLES.includes(value as Role) ? value as Role : ROLES.CUSTOMER;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const payload = verifyAccessToken(header.slice(7));
      const user = await User.findById(payload.userId).select('isActive role email').lean();
      if (!user || !user.isActive) throw AppError.unauthorized('Account is inactive', 'INACTIVE_ACCOUNT');
      req.user = {
        userId: payload.userId,
        email: typeof user.email === 'string' ? user.email : payload.email,
        role: assertRole(user.role),
        type: 'access',
      };
      next();
      return;
    }

    if (!req.headers.cookie) throw AppError.unauthorized('Bearer token required', 'NO_TOKEN');
    const session = await getBetterAuth().api.getSession({
      headers: fromNodeHeaders(req.headers),
      query: { disableCookieCache: true },
    });
    if (!session?.session || !session.user) throw AppError.unauthorized('Invalid or expired session', 'INVALID_SESSION');
    const user = session.user as { id?: string; email?: string; role?: unknown; isActive?: unknown };
    if (!user.id || !user.email || user.isActive === false) {
      throw AppError.unauthorized('Account is inactive', 'INACTIVE_ACCOUNT');
    }
    // Double-check local user record so admin-blocked users are rejected even if Better Auth session lingers.
    const local = await User.findById(user.id).select('isActive role').lean();
    if (!local || !local.isActive) throw AppError.unauthorized('Account is inactive', 'INACTIVE_ACCOUNT');
    req.user = {
      userId: user.id,
      email: user.email,
      role: assertRole(local.role ?? user.role),
      type: 'access',
    };
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Populates req.user when a caller supplies credentials, while leaving
 * unauthenticated public catalog reads working.
 */
export async function optionalAuthenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.headers.authorization && !req.headers.cookie) {
    next();
    return;
  }
  await authenticate(req, res, (err?: unknown) => {
    if (err) {
      delete req.user;
      next();
      return;
    }
    next();
  });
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
