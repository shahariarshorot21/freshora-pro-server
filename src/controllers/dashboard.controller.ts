import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { ROLES } from '../constants/index.js';
import * as service from '../services/dashboard.service.js';
import { sendResponse } from '../utils/sendResponse.js';

function userId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.userId;
}

export async function admin(req: Request, res: Response): Promise<void> {
  if (req.user?.role !== ROLES.ADMIN) throw AppError.forbidden();
  sendResponse(res, { statusCode: 200, message: 'Admin dashboard data retrieved', data: await service.adminDashboard() });
}

export async function manager(req: Request, res: Response): Promise<void> {
  if (req.user?.role !== ROLES.STORE_MANAGER) throw AppError.forbidden();
  sendResponse(res, { statusCode: 200, message: 'Store manager dashboard data retrieved', data: await service.managerDashboard(userId(req)) });
}

export async function customer(req: Request, res: Response): Promise<void> {
  if (req.user?.role !== ROLES.CUSTOMER) throw AppError.forbidden();
  sendResponse(res, { statusCode: 200, message: 'Customer dashboard data retrieved', data: await service.customerDashboard(userId(req)) });
}
