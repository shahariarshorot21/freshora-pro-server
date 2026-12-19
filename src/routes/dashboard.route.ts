import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/dashboard.controller.js';

const router = Router();
router.use(authenticate, requireActiveUser);

router.get('/admin', authorize(ROLES.ADMIN), catchAsync(controller.admin));
router.get('/manager', authorize(ROLES.STORE_MANAGER), catchAsync(controller.manager));
router.get('/customer', authorize(ROLES.CUSTOMER), catchAsync(controller.customer));

export default router;
