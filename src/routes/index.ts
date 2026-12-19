import { Router } from 'express';
import authRoute from './auth.route.js';
import storeRoute from './store.route.js';
import categoryRoute from './category.route.js';
import productRoute from './product.route.js';
import orderRoute from './order.route.js';
import paymentRoute from './payment.route.js';
import dashboardRoute from './dashboard.route.js';
import aiRoute from './ai.route.js';
import itemRoute from '../modules/item/item.route.js';

const router = Router();

router.use('/auth', authRoute);
router.use('/stores', storeRoute);
router.use('/categories', categoryRoute);
router.use('/products', productRoute);
router.use('/orders', orderRoute);
router.use('/payments', paymentRoute);
router.use('/dashboard', dashboardRoute);
router.use('/ai', aiRoute);
router.use('/items', itemRoute);

export default router;
