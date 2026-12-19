import type { Request, Response } from 'express';
import { sendResponse } from '../../utils/sendResponse.js';
import { getItemHealth } from './item.service.js';

export function itemHealth(_req: Request, res: Response): void {
  sendResponse(res, { statusCode: 200, message: 'Item module healthy', data: getItemHealth() });
}
