import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, requireActiveUser } from '../middlewares/auth.js';
import { enforceAiUsageLimit } from '../middlewares/aiUsage.js';
import { validate } from '../middlewares/validate.js';
import * as controller from '../controllers/ai.controller.js';
import {
  aiMealPlanSchema,
  aiQuerySchema,
  aiRecommendationSchema,
  aiUnitExplanationSchema,
} from '../validations/ai.validation.js';

const router = Router();
router.use(authenticate, requireActiveUser, enforceAiUsageLimit);
router.post('/ask', validate(aiQuerySchema), catchAsync(controller.ask));
router.post('/recommendations', validate(aiRecommendationSchema), catchAsync(controller.recommendations));
router.post('/meal-plans/weekly', validate(aiMealPlanSchema), catchAsync(controller.weeklyMealPlan));
router.post('/units/explain', validate(aiUnitExplanationSchema), catchAsync(controller.explainUnits));

export default router;
