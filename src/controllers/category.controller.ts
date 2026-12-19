import type { Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { uploadImage } from '../utils/cloudinary.js';
import * as service from '../services/category.service.js';
import { sendResponse } from '../utils/sendResponse.js';

export async function create(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 201, message: 'Category created', data: await service.createCategory(req.body) });
}

export async function list(req: Request, res: Response): Promise<void> {
  const result = await service.listCategories(req.query);
  sendResponse(res, { statusCode: 200, message: 'Categories retrieved', data: result.categories, meta: result.meta });
}

export async function getById(req: Request, res: Response): Promise<void> {
  sendResponse(res, { statusCode: 200, message: 'Category retrieved', data: await service.getCategory(String(req.params.categoryId)) });
}

export async function update(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Category updated',
    data: await service.updateCategory(String(req.params.categoryId), req.body),
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await service.deleteCategory(String(req.params.categoryId));
  sendResponse(res, { statusCode: 200, message: 'Category deleted' });
}

export async function uploadImageForCategory(req: Request, res: Response): Promise<void> {
  if (!req.file) throw AppError.badRequest('Image file is required', 'IMAGE_REQUIRED');
  const asset = await uploadImage(req.file, 'categories');
  sendResponse(res, {
    statusCode: 200,
    message: 'Category image uploaded',
    data: await service.setCategoryImage(String(req.params.categoryId), asset),
  });
}
