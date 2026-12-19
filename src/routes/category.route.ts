import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { upload } from '../middlewares/upload.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/category.controller.js';
import {
  categoryIdParam,
  createCategorySchema,
  updateCategorySchema,
} from '../validations/catalog.validation.js';
import { z } from 'zod';
import { paginationQuery } from '../validations/common.js';

const router = Router();

router.get('/', validate(z.object({ query: paginationQuery.extend({ search: z.string().trim().max(100).optional(), isActive: z.enum(['true', 'false']).optional() }) })), catchAsync(controller.list));
router.get('/:categoryId', validate(categoryIdParam), catchAsync(controller.getById));

router.use(authenticate, requireActiveUser, authorize(ROLES.ADMIN, ROLES.STORE_MANAGER));
router.post('/', validate(createCategorySchema), catchAsync(controller.create));
router.patch('/:categoryId', validate(updateCategorySchema), catchAsync(controller.update));
router.delete('/:categoryId', validate(categoryIdParam), catchAsync(controller.remove));
router.post('/:categoryId/image', upload.single('image'), catchAsync(controller.uploadImageForCategory));

export default router;
