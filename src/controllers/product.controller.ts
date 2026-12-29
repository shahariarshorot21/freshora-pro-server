import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { ROLES, type Role } from '../constants/index.js';
import { uploadImages } from '../utils/cloudinary.js';
import * as service from '../services/product.service.js';
import { sendResponse } from '../utils/sendResponse.js';

function actor(req: Request): { role: Role; userId: string } {
  if (!req.user) throw AppError.unauthorized();
  return { role: req.user.role, userId: req.user.userId };
}

export async function create(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  sendResponse(res, { statusCode: 201, message: 'Product created', data: await service.createProduct(req.body, role, userId) });
}

export async function list(req: Request, res: Response): Promise<void> {
  // Authenticated scopes must never silently fall back to the public approved-only list.
  if (req.query.scope === 'store') {
    if (!req.user) throw AppError.unauthorized('Authentication required', 'NO_TOKEN');
    if (req.user.role !== ROLES.ADMIN && req.user.role !== ROLES.STORE_MANAGER) {
      throw AppError.forbidden('You can only access your own store products', 'PRODUCT_ACCESS_DENIED');
    }
  }
  const result = await service.listProducts(req.query, req.user?.role, req.user?.userId);
  sendResponse(res, { statusCode: 200, message: 'Products retrieved', data: result.products, meta: result.meta });
}

export async function getById(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Product retrieved', data: await service.getProduct(String(req.params.productId), req.user?.role, req.user?.userId) });
}

export async function setApprovalStatus(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Product approval status updated',
    data: await service.setProductApprovalStatus(String(req.params.productId), req.body.approvalStatus, role, userId),
  });
}

export async function update(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Product updated',
    data: await service.updateProduct(String(req.params.productId), req.body, role, userId),
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  await service.deleteProduct(String(req.params.productId), role, userId);
  sendResponse(res, { statusCode: 200, message: 'Product deleted' });
}

export async function uploadImagesForProduct(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  const files = (req.files as Express.Multer.File[] | undefined) ?? (req.file ? [req.file] : []);
  if (!files.length) throw AppError.badRequest('At least one image is required', 'IMAGE_REQUIRED');
  const assets = await uploadImages(files, 'products');
  sendResponse(res, {
    statusCode: 200,
    message: 'Product images uploaded',
    data: await service.attachProductImages(String(req.params.productId), assets, role, userId),
  });
}
