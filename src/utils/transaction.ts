import mongoose, { type ClientSession } from 'mongoose';
import { AppError } from '../errors/AppError.js';

export async function withTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  if (mongoose.connection.readyState !== 1) {
    throw AppError.internal('Database is not connected', 'DB_NOT_CONNECTED');
  }
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
