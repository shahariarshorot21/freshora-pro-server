import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/order.controller.js';
import {
  addToCartSchema,
  cancelOrderSchema,
  checkoutSchema,
  orderIdParam,
  orderQuerySchema,
  updateCartItemSchema,
  updateOrderStatusSchema,
} from '../validations/order.validation.js';

const router = Router();

router.use(authenticate, requireActiveUser);

router.get('/cart', catchAsync(controller.getCart));
router.post('/cart/items', validate(addToCartSchema), catchAsync(controller.addToCart));
router.patch('/cart/items/:productId', validate(updateCartItemSchema), catchAsync(controller.updateCartItem));
router.delete('/cart/items/:productId', catchAsync(controller.removeCartItem));
router.post('/checkout', validate(checkoutSchema), catchAsync(controller.checkout));

router.get('/', validate(orderQuerySchema), catchAsync(controller.listOrders));
router.get('/:orderId', validate(orderIdParam), catchAsync(controller.getOrder));
router.post('/:orderId/cancel', validate(cancelOrderSchema), catchAsync(controller.cancelOrder));
router.patch('/:orderId/status', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), validate(updateOrderStatusSchema), catchAsync(controller.updateStatus));

export default router;
