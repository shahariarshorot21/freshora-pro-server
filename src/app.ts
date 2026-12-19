import express, { type Request } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import env from './config/env.js';
import { isDatabaseConnected } from './config/database.js';
import router from './routes/index.js';
import { globalErrorHandler, notFoundHandler } from './middlewares/globalErrorHandler.js';
import { sendResponse } from './utils/sendResponse.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL.split(',').map((url) => url.trim()), credentials: true }));
app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buf) => {
    if ((req as Request).originalUrl.startsWith('/api/v1/payments/stripe/webhook')) {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    }
  },
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, statusCode: 429, message: 'Too many requests, please try again later', data: null },
}));

app.get('/', (_req, res) => {
  sendResponse(res, {
    statusCode: 200,
    message: 'GreenBasket backend API is running',
    data: { name: 'GreenBasket', version: '1.0.0', environment: env.NODE_ENV },
  });
});

app.get('/health', (_req, res) => {
  sendResponse(res, {
    statusCode: 200,
    message: 'Health check',
    data: { status: 'ok', database: isDatabaseConnected() ? 'connected' : 'disconnected', uptime: process.uptime() },
  });
});

app.use('/api/v1', router);
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
