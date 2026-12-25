
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Request, Response } from 'express';
import app from '../src/app.js';
import { connectDatabase } from '../src/config/database.js';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  try {
    await connectDatabase();
    app(req as unknown as Request, res as unknown as Response);
  } catch (error) {
    console.error('Vercel API error:', error);

    res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
}
