import type { Request, Response } from 'express';
import * as service from '../services/ai.service.js';
import { sendResponse } from '../utils/sendResponse.js';

export async function ask(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'AI assistant response generated',
    data: await service.askGroceryAssistant(
      req.body.message,
      req.body.conversation,
      {
        storeId: req.body.storeId,
        categoryId: req.body.categoryId,
      },
      req.user?.userId,
    ),
  });
}

export async function recommendations(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Product recommendations generated',
    data: await service.recommendAlternatives(req.body),
  });
}

export async function weeklyMealPlan(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Weekly meal plan generated',
    data: await service.weeklyMealPlan(req.body),
  });
}

export async function explainUnits(req: Request, res: Response): Promise<void> {
  sendResponse(res, {
    statusCode: 200,
    message: 'Unit explanation generated',
    data: await service.explainUnits(req.body),
  });
}
