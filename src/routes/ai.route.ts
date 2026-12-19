import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as controller from '../controllers/ai.controller.js';
import { aiQuerySchema } from '../validations/ai.validation.js';

const router = Router();
router.use(authenticate, requireActiveUser);
router.post('/ask', validate(aiQuerySchema), catchAsync(controller.ask));

export default router;
