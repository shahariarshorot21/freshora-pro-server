import type { JwtPayload } from 'jsonwebtoken';
import type { Role } from '../constants/index.js';

export interface AuthPayload extends JwtPayload {
  userId: string;
  email: string;
  role: Role;
  type: 'access' | 'refresh';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export {};
