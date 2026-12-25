
import app from './app.js';
import { closeBetterAuth } from './config/betterAuth.js';
import {
  connectDatabase,
  disconnectDatabase,
} from './config/database.js';
import env from './config/env.js';

async function bootstrap(): Promise<void> {
  try {
    await connectDatabase();

    console.log('MongoDB connected');

    const server = app.listen(env.PORT, () => {
      console.log(`FresHora server running on port ${env.PORT}`);
    });

    const shutdown = async (signal: string): Promise<void> => {
      console.log(`${signal} received; shutting down`);

      server.close(async () => {
        await disconnectDatabase();
        await closeBetterAuth();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));

    process.on('unhandledRejection', (reason) => {
      console.error('Unhandled rejection:', reason);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

void bootstrap();
