import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import type { AuthPayload } from '../types/index.js';
import type { Role } from '../constants/index.js';

export function signAccessToken(userId: string, email: string, role: Role): string {
  return jwt.sign({ userId, email, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(userId: string, email: string, role: Role): string {
  const secret = env.JWT_REFRESH_SECRET;
  if (!secret) throw AppError.internal('Refresh token secret is not configured', 'REFRESH_SECRET_MISSING');
  return jwt.sign({ userId, email, role, type: 'refresh' }, secret, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AuthPayload {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthPayload;
    if (payload.type !== 'access') throw new Error('Invalid token type');
    return payload;
  } catch {
    throw AppError.unauthorized('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
  }
}

export function verifyRefreshToken(token: string): AuthPayload {
  const secret = env.JWT_REFRESH_SECRET;
  if (!secret) throw AppError.internal('Refresh token secret is not configured', 'REFRESH_SECRET_MISSING');
  try {
    const payload = jwt.verify(token, secret) as AuthPayload;
    if (payload.type !== 'refresh') throw new Error('Invalid token type');
    return payload;
  } catch {
    throw AppError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }
}
