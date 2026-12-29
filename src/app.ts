import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv'
dotenv.config()
import { rateLimit } from 'express-rate-limit';
import { toNodeHandler } from 'better-auth/node';
import env from './config/env.js';
import { getBetterAuth } from './config/betterAuth.js';
import { isDatabaseConnected } from './config/database.js';
import router from './routes/index.js';
import { globalErrorHandler, notFoundHandler } from './middlewares/globalErrorHandler.js';
import { sendResponse } from './utils/sendResponse.js';

const app = express();
const clienturl =  process.env.CLIENT_URL as string
const localOrigins = env.isProduction
  ? []
  : ['http://localhost:3000', 'http://127.0.0.1:3000'];
const allowedOrigins = [
  ...clienturl.split(',').map((url) => url.trim()),
  ...localOrigins,
];
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
    limit: env.NODE_ENV === 'development' ? 2000 : env.RATE_LIMIT_MAX || 200,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      statusCode: 429,
      message: 'Too many requests, please try again later',
      data: null,
    },
  }),
);


const betterAuthHandler = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await toNodeHandler(getBetterAuth().handler)(req, res);
  } catch (error) {
    next(error);
  }
};
app.all('/api/v1/auth/better', betterAuthHandler);
app.all('/api/v1/auth/better/*splat', betterAuthHandler);

app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buf) => {
    if ((req as Request).originalUrl.startsWith('/api/v1/payments/stripe/webhook')) {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    }
  },
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.get('/', (_req, res) => {
  sendResponse(res, {
    statusCode: 200,
    message: 'Freshora backend API is running',
    data: { name: 'FresHora', version: '1.0.0', environment: env.NODE_ENV },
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