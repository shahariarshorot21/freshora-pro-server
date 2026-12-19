import { Router } from 'express';
import { itemHealth } from './item.controller.js';

const router = Router();
router.get('/health', itemHealth);
export default router;
