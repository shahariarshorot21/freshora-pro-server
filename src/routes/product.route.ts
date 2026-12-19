import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { upload } from '../middlewares/upload.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/product.controller.js';
import {
  createProductSchema,
  productIdParam,
  productQuerySchema,
  updateProductSchema,
} from '../validations/catalog.validation.js';

const router = Router();

router.get('/', validate(productQuerySchema), catchAsync(controller.list));
router.get('/:productId', validate(productIdParam), catchAsync(controller.getById));

router.use(authenticate, requireActiveUser, authorize(ROLES.ADMIN, ROLES.STORE_MANAGER));
router.post('/', validate(createProductSchema), catchAsync(controller.create));
router.patch('/:productId', validate(updateProductSchema), catchAsync(controller.update));
router.delete('/:productId', validate(productIdParam), catchAsync(controller.remove));
router.post('/:productId/images', upload.array('images', 10), catchAsync(controller.uploadImagesForProduct));

export default router;
