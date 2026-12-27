import type { Request, Response } from 'express';
import * as authService from '../services/auth.service.js';
import * as passwordResetService from '../services/passwordReset.service.js';
import { sendResponse } from '../utils/sendResponse.js';
import { AppError } from '../errors/AppError.js';

function currentUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.userId;
}

function applySessionCookies(res: Response, cookies?: string[]): void {
  if (cookies?.length) res.setHeader('Set-Cookie', cookies);
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.registerUser(req.body);
  applySessionCookies(res, result.setCookie);
  sendResponse(res, { statusCode: 201, message: 'Registration successful', data: result });
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.loginUser(req.body.email, req.body.password);
  applySessionCookies(res, result.setCookie);
  sendResponse(res, { statusCode: 200, message: 'Login successful', data: result });
}

export async function googleLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.loginWithGoogle(req.body.idToken);
  applySessionCookies(res, result.setCookie);
  sendResponse(res, { statusCode: 200, message: 'Google sign-in successful', data: result });
}

export async function logout(req: Request, res: Response): Promise<void> {
  try {
    const cookies = await authService.logoutUser(req.headers);
    applySessionCookies(res, cookies);
  } catch {
    // Token-based clients may not have a Better Auth session cookie; logout is still successful client-side.
  }
  sendResponse(res, { statusCode: 200, message: 'Logged out', data: { success: true } });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const result = await authService.rotateRefreshToken(req.body.refreshToken);
  sendResponse(res, { statusCode: 200, message: 'Tokens refreshed', data: result });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const result = await passwordResetService.requestPasswordReset(req.body.email);
  sendResponse(res, {
    statusCode: 200,
    message: result.message,
    data: result.devResetUrl ? { devResetUrl: result.devResetUrl } : null,
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const result = await passwordResetService.resetPassword(req.body.token, req.body.password);
  sendResponse(res, { statusCode: 200, message: result.message, data: { success: true } });
}

export async function getProfile(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Profile retrieved', data: await authService.getProfile(currentUserId(req)) });
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Profile updated', data: await authService.updateProfile(currentUserId(req), req.body) });
}

export async function addAddress(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 201, message: 'Address added', data: await authService.addAddress(currentUserId(req), req.body) });
}

export async function updateAddress(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Address updated', data: await authService.updateAddress(currentUserId(req), String(req.params.addressId), req.body) });
}

export async function deleteAddress(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Address removed', data: await authService.deleteAddress(currentUserId(req), String(req.params.addressId)) });
}

export async function createManager(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 201, message: 'Store manager created', data: await authService.createStoreManager(req.body) });
}

export async function listUsers(_req: Request, res: Response): Promise<void> {
  const users = await authService.listUsers();
  sendResponse(res, { statusCode: 200, message: 'Users retrieved', data: users, meta: { total: users.length } });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'User updated',
    data: await authService.updateUserByAdmin(String(req.params.userId), req.body, req.user?.userId),
  });
}
