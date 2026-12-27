import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, isAdmin, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/auth.controller.js';
import {
  addAddressSchema,
  adminUpdateUserSchema,
  createManagerSchema,
  forgotPasswordSchema,
  googleSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateAddressSchema,
  updateProfileSchema,
} from '../validations/auth.validation.js';

const router = Router();

router.post('/register', validate(registerSchema), catchAsync(controller.register));
router.post('/login', validate(loginSchema), catchAsync(controller.login));
router.post('/google', validate(googleSchema), catchAsync(controller.googleLogin));
router.post('/refresh', validate(refreshSchema), catchAsync(controller.refresh));
router.post('/forgot-password', validate(forgotPasswordSchema), catchAsync(controller.forgotPassword));
router.post('/reset-password', validate(resetPasswordSchema), catchAsync(controller.resetPassword));

router.use(authenticate, requireActiveUser);
router.post('/logout', catchAsync(controller.logout));
router.get('/me', catchAsync(controller.getProfile));
router.patch('/me', validate(updateProfileSchema), catchAsync(controller.updateProfile));
router.post('/me/addresses', validate(addAddressSchema), catchAsync(controller.addAddress));
router.patch('/me/addresses/:addressId', validate(updateAddressSchema), catchAsync(controller.updateAddress));
router.delete('/me/addresses/:addressId', catchAsync(controller.deleteAddress));

router.post('/managers', authorize(ROLES.ADMIN), validate(createManagerSchema), catchAsync(controller.createManager));
router.get('/users', isAdmin, catchAsync(controller.listUsers));
router.patch('/users/:userId', isAdmin, validate(adminUpdateUserSchema), catchAsync(controller.updateUser));

export default router;
