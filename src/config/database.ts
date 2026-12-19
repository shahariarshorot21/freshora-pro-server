import mongoose from 'mongoose';
import env from './env.js';

let connectionPromise: Promise<typeof mongoose> | null = null;

export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (connectionPromise) return connectionPromise;

  mongoose.set('strictQuery', true);
  connectionPromise = mongoose.connect(env.DATABASE_URL, {
    dbName: process.env.DATABASE_NAME || undefined,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    await connectionPromise;
    return mongoose;
  } catch (error) {
    connectionPromise = null;
    throw error;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  connectionPromise = null;
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
