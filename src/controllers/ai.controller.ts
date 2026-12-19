import type { Request, Response } from 'express';
import * as service from '../services/ai.service.js';
import { sendResponse } from '../utils/sendResponse.js';

export async function ask(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'AI assistant response generated',
    data: await service.askGroceryAssistant(req.body.message, req.body.conversation),
  });
}
