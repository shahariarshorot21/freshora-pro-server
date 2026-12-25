import { Router } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { authenticate, requireActiveUser } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { paymentIdParam, paymentOrderParam } from '../validations/payment.validation.js';
import * as orderController from '../controllers/order.controller.js';
import * as paymentController from '../controllers/payment.controller.js';

const router = Router();

router.get('/providers', catchAsync(paymentController.configuredProviders));
router.post('/stripe/webhook', catchAsync(paymentController.stripeWebhook));
router.post('/sslcommerz/ipn', catchAsync(paymentController.sslCommerzIpn));
router.all('/success/:orderId', catchAsync(orderController.paymentSuccess));
router.all('/success', catchAsync(orderController.paymentSuccess));
router.all('/fail/:orderId', catchAsync(orderController.paymentFail));
router.all('/fail', catchAsync(orderController.paymentFail));
router.all('/cancel/:orderId', catchAsync(orderController.paymentCancel));
router.all('/cancel', catchAsync(orderController.paymentCancel));

router.use(authenticate, requireActiveUser);
router.post('/verify-stripe-session', catchAsync(orderController.verifyStripeSession));
router.get('/transactions', catchAsync(orderController.listTransactions));
router.get('/payments', catchAsync(paymentController.listPayments));
router.get('/status/:orderId', validate(paymentOrderParam), catchAsync(paymentController.paymentStatus));
router.get('/payments/:paymentId', validate(paymentIdParam), catchAsync(paymentController.paymentById));

export default router;
