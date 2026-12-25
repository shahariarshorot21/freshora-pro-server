import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, authorize, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { ROLES } from '../constants/index.js';
import * as controller from '../controllers/order.controller.js';
import {
  addToCartSchema,
  cancelOrderSchema,
  cartQuantityDeltaSchema,
  checkoutSchema,
  orderIdParam,
  orderQuerySchema,
  updateCartItemSchema,
  updateOrderStatusSchema,
} from '../validations/order.validation.js';

const router = Router();

router.use(authenticate, requireActiveUser);

router.get('/cart', authorize(ROLES.CUSTOMER), catchAsync(controller.getCart));
router.delete('/cart', authorize(ROLES.CUSTOMER), catchAsync(controller.clearCart));
router.post('/cart/items', authorize(ROLES.CUSTOMER), validate(addToCartSchema), catchAsync(controller.addToCart));
router.patch('/cart/items/:productId', authorize(ROLES.CUSTOMER), validate(updateCartItemSchema), catchAsync(controller.updateCartItem));
router.post('/cart/items/:productId/increment', authorize(ROLES.CUSTOMER), validate(cartQuantityDeltaSchema), catchAsync(controller.incrementCartItem));
router.post('/cart/items/:productId/decrement', authorize(ROLES.CUSTOMER), validate(cartQuantityDeltaSchema), catchAsync(controller.decrementCartItem));
router.delete('/cart/items/:productId', authorize(ROLES.CUSTOMER), catchAsync(controller.removeCartItem));
router.post('/checkout', authorize(ROLES.CUSTOMER), validate(checkoutSchema), catchAsync(controller.checkout));

router.get('/', catchAsync(controller.listOrders));
router.get('/:orderId', validate(orderIdParam), catchAsync(controller.getOrder));
router.post('/:orderId/cancel', validate(cancelOrderSchema), catchAsync(controller.cancelOrder));
router.patch('/:orderId/status', authorize(ROLES.ADMIN, ROLES.STORE_MANAGER), validate(updateOrderStatusSchema), catchAsync(controller.updateStatus));

export default router;
