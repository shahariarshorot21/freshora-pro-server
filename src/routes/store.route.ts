import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { upload } from '../middlewares/upload.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/store.controller.js';
import {
  createStoreSchema,
  listStoresSchema,
  managerAssignmentSchema,
  storeActivationSchema,
  storeIdParam,
  updateStoreSchema,
} from '../validations/store.validation.js';

const router = Router();

router.get('/', validate(listStoresSchema), catchAsync(controller.list));
router.get('/my', authenticate, requireActiveUser, authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), catchAsync(controller.getMine));
router.get('/:storeId', validate(storeIdParam), catchAsync(controller.getById));

router.use(authenticate, requireActiveUser);
router.post('/', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), validate(createStoreSchema), catchAsync(controller.create));
router.patch('/:storeId/manager', authorize(ROLES.ADMIN), validate(managerAssignmentSchema), catchAsync(controller.assignManager));
router.patch('/:storeId/activation', authorize(ROLES.ADMIN), validate(storeActivationSchema), catchAsync(controller.setActivation));
router.patch('/:storeId', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), validate(updateStoreSchema), catchAsync(controller.update));
router.delete('/:storeId', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), validate(storeIdParam), catchAsync(controller.remove));
router.post('/:storeId/logo', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), upload.single('image'), catchAsync(controller.uploadLogo));
router.post('/:storeId/cover', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), upload.single('image'), catchAsync(controller.uploadCover));

export default router;
