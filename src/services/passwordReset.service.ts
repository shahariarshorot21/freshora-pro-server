import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { hashPassword } from 'better-auth/crypto';
import mongoose, { Types } from 'mongoose';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { PasswordResetToken } from '../models/PasswordResetToken.js';
import { User } from '../models/User.js';
import { invalidateUserSessions } from './auth.service.js';

const RESET_TTL_MS = 30 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function sendResetEmail(email: string, resetUrl: string): Promise<void> {
  if (!env.mailConfigured) return;
  const endpoint = env.MAIL_API_URL ?? 'https://api.resend.com/emails';
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.MAIL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [email],
      subject: 'Reset your FresHora password',
      html: `<p>We received a request to reset your FresHora password.</p><p><a href="${resetUrl}">Reset your password</a></p><p>This link expires in 30 minutes. If you did not request it, you can ignore this email.</p>`,
    }),
  });
  if (!response.ok) {
    throw AppError.internal('Password reset email could not be sent', 'RESET_EMAIL_FAILED');
  }
}

/**
 * Always returns the same generic message to avoid disclosing whether an email
 * is registered. A dev-only reset link is returned when email delivery is not
 * configured locally so the flow can be verified without SMTP credentials.
 */
export async function requestPasswordReset(emailInput: string): Promise<{ message: string; devResetUrl?: string }> {
  const email = normalizeEmail(emailInput);
  const candidates = await User.find({ email: { $type: 'string' } }).select('_id email isActive').lean();
  const user = candidates.find((candidate) => normalizeEmail(candidate.email) === email);
  const generic = 'If an account exists for that email, a password reset link has been sent.';

  if (!user || !user.isActive) return { message: generic };

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  await PasswordResetToken.deleteMany({ userId: user._id, usedAt: { $exists: false } });
  await PasswordResetToken.create({
    userId: user._id as Types.ObjectId,
    tokenHash,
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  });

  const clientBaseUrl = env.CLIENT_URL.split(',')[0].trim().replace(/\/+$/, '');
  const resetUrl = `${clientBaseUrl}/reset-password?token=${token}`;
  await sendResetEmail(email, resetUrl);

  if (!env.isProduction && !env.mailConfigured) {
    return { message: generic, devResetUrl: resetUrl };
  }
  return { message: generic };
}

export async function resetPassword(token: string, password: string): Promise<{ message: string }> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    throw AppError.badRequest('Invalid or expired reset link', 'INVALID_RESET_TOKEN');
  }
  const tokenHash = hashToken(token);
  const record = await PasswordResetToken.findOne({
    tokenHash,
    usedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  });
  if (!record) throw AppError.badRequest('Invalid or expired reset link', 'INVALID_RESET_TOKEN');

  // Single-use guarantee even under concurrent submissions.
  const claimed = await PasswordResetToken.updateOne(
    { _id: record._id, usedAt: { $exists: false } },
    { $set: { usedAt: new Date() } },
  );
  if (claimed.modifiedCount === 0) throw AppError.badRequest('Invalid or expired reset link', 'INVALID_RESET_TOKEN');

  const [passwordHash, betterAuthPassword] = await Promise.all([
    bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS),
    hashPassword(password),
  ]);
  const updated = await User.findByIdAndUpdate(
    record.userId,
    { $set: { passwordHash }, $unset: { refreshTokenHash: '' } },
    { new: true },
  );
  if (!updated) throw AppError.notFound('Account not found', 'USER_NOT_FOUND');

  // Better Auth authenticates credential accounts against its own `accounts` collection.
  // Updating both stores prevents the previous password from remaining valid.
  if (mongoose.connection.db) {
    const userId = String(record.userId);
    const userFilter: Record<string, unknown>[] = [{ userId }];
    if (mongoose.Types.ObjectId.isValid(userId)) {
      userFilter.push({ userId: new mongoose.Types.ObjectId(userId) });
    }
    await mongoose.connection.db.collection('accounts').updateMany(
      { providerId: 'credential', $or: userFilter },
      { $set: { password: betterAuthPassword, updatedAt: new Date() } },
    );
  }

  await invalidateUserSessions(String(record.userId));
  return { message: 'Password updated. You can now sign in with your new password.' };
}
