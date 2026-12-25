import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import type { Role } from '../constants/index.js';
import { uploadImage } from '../utils/cloudinary.js';
import * as service from '../services/store.service.js';
import { sendResponse } from '../utils/sendResponse.js';

function actor(req: Request): { role: Role; userId: string } {
  if (!req.user) throw AppError.unauthorized();
  return { role: req.user.role, userId: req.user.userId };
}

export async function create(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  sendResponse(res, { statusCode: 201, message: 'Store created', data: await service.createStore(req.body, role, userId) });
}

export async function list(req: Request, res: Response): Promise<void> {
  const result = await service.listStores(req.query);
  sendResponse(res, { statusCode: 200, message: 'Stores retrieved', data: result.stores, meta: result.meta });
}

export async function getMine(req: Request, res: Response): Promise<void> {
  const { userId } = actor(req);
  sendResponse(res, { statusCode: 200, message: 'Stores retrieved', data: await service.getMyStores(userId) });
}

export async function getById(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Store retrieved', data: await service.getStoreById(String(req.params.storeId)) });
}

export async function update(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  sendResponse(res, {
    statusCode: 200,
    message: 'Store updated',
    data: await service.updateStore(String(req.params.storeId), role, userId, req.body),
  });
}

export async function assignManager(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Store manager assigned',
    data: await service.assignStoreManager(String(req.params.storeId), String(req.body.managerId)),
  });
}

export async function setActivation(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Store activation updated',
    data: await service.setStoreActivation(String(req.params.storeId), req.body),
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  await service.deleteStore(String(req.params.storeId), role, userId);
  sendResponse(res, { statusCode: 200, message: 'Store deleted' });
}

export async function uploadLogo(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  if (!req.file) throw AppError.badRequest('Image file is required', 'IMAGE_REQUIRED');
  const asset = await uploadImage(req.file, 'stores/logos');
  sendResponse(res, {
    statusCode: 200,
    message: 'Store logo uploaded',
    data: await service.attachStoreImage(String(req.params.storeId), 'logo', role, userId, asset),
  });
}

export async function uploadCover(req: Request, res: Response): Promise<void> {
  const { role, userId } = actor(req);
  if (!req.file) throw AppError.badRequest('Image file is required', 'IMAGE_REQUIRED');
  const asset = await uploadImage(req.file, 'stores/covers');
  sendResponse(res, {
    statusCode: 200,
    message: 'Store cover image uploaded',
    data: await service.attachStoreImage(String(req.params.storeId), 'coverImage', role, userId, asset),
  });
}

