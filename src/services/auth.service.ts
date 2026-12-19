import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { ROLES, type Role } from '../constants/index.js';
import { User, type UserDocument } from '../models/User.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { addressSchema } from '../validations/common.js';

const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn: string;
}

export interface AuthResult {
  user: Record<string, unknown>;
  tokens: AuthTokens;
}

function sanitizeUser(user: UserDocument): Record<string, unknown> {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    avatar: user.avatar,
    emailVerified: user.emailVerified,
    addresses: user.addresses,
    managedStores: user.managedStores.map(String),
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function issueTokens(user: UserDocument): AuthTokens {
  const tokens: AuthTokens = {
    accessToken: signAccessToken(user._id.toString(), user.email, user.role),
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
  if (env.JWT_REFRESH_SECRET) tokens.refreshToken = signRefreshToken(user._id.toString(), user.email, user.role);
  return tokens;
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
}): Promise<AuthResult> {
  const existing = await User.exists({ email: input.email });
  if (existing) throw AppError.conflict('Email is already registered', 'EMAIL_EXISTS');

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    phone: input.phone,
    role: ROLES.CUSTOMER,
    emailVerified: false,
  });
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function loginUser(email: string, password: string): Promise<AuthResult> {
  const user = await User.findOne({ email }).select('+passwordHash +addresses');
  if (!user) throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
  if (!user.passwordHash) throw AppError.unauthorized('Use Google sign-in for this account', 'PASSWORD_NOT_SET');
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function loginWithGoogle(idToken: string): Promise<AuthResult> {
  if (!googleClient) throw AppError.internal('Google OAuth is not configured', 'GOOGLE_OAUTH_NOT_CONFIGURED');
  const ticket = await googleClient.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.email || !payload.email_verified) {
    throw AppError.unauthorized('Google account email is not verified', 'GOOGLE_EMAIL_UNVERIFIED');
  }

  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email: payload.email.toLowerCase() }] }).select('+addresses');
  if (!user) {
    user = await User.create({
      name: payload.name ?? payload.email.split('@')[0],
      email: payload.email.toLowerCase(),
      googleId: payload.sub,
      emailVerified: true,
      role: ROLES.CUSTOMER,
      avatar: { url: payload.picture ?? '' },
    });
  } else if (user.googleId !== payload.sub) {
    throw AppError.conflict('Email is registered with another authentication method', 'EMAIL_CONFLICT');
  }
  if (!user.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function rotateRefreshToken(token: string): Promise<AuthResult> {
  const payload = verifyRefreshToken(token);
  const user = await User.findById(payload.userId).select('+addresses');
  if (!user || !user.isActive) throw AppError.unauthorized('Account not found or inactive', 'INVALID_ACCOUNT');
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function getProfile(userId: string): Promise<Record<string, unknown>> {
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  return sanitizeUser(user);
}

export async function updateProfile(userId: string, input: { name?: string; phone?: string; avatarUrl?: string }): Promise<Record<string, unknown>> {
  const update: Record<string, unknown> = {};
  if (input.name) update.name = input.name;
  if (input.phone) update.phone = input.phone;
  if (input.avatarUrl) update.avatar = { url: input.avatarUrl };
  await User.findByIdAndUpdate(userId, { $set: update }, { new: true, runValidators: true });
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  return sanitizeUser(user);
}

export async function addAddress(userId: string, address: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  const parsed = addressSchema.safeParse(address);
  if (!parsed.success) throw AppError.badRequest('Invalid address', 'INVALID_ADDRESS', parsed.error.issues);
  if (parsed.data.isDefault) user.addresses.forEach((item) => { item.isDefault = false; });
  user.addresses.push(parsed.data);
  await user.save();
  return sanitizeUser(user);
}

export async function updateAddress(userId: string, addressId: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  const address = user.addresses.find((item) => item._id?.toString() === addressId);
  if (!address) throw AppError.notFound('Address not found', 'ADDRESS_NOT_FOUND');
  const parsed = addressSchema.partial().safeParse(patch);
  if (!parsed.success) throw AppError.badRequest('Invalid address', 'INVALID_ADDRESS', parsed.error.issues);
  if (parsed.data.isDefault) user.addresses.forEach((item) => { item.isDefault = false; });
  Object.assign(address, parsed.data);
  await user.save();
  return sanitizeUser(user);
}

export async function deleteAddress(userId: string, addressId: string): Promise<Record<string, unknown>> {
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  const address = user.addresses.find((item) => item._id?.toString() === addressId);
  if (!address) throw AppError.notFound('Address not found', 'ADDRESS_NOT_FOUND');
  user.addresses = user.addresses.filter((item) => item._id?.toString() !== addressId);
  await user.save();
  return sanitizeUser(user);
}

export async function createStoreManager(input: { name: string; email: string; password: string; phone?: string }): Promise<Record<string, unknown>> {
  if (await User.exists({ email: input.email })) throw AppError.conflict('Email is already registered', 'EMAIL_EXISTS');
  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);
  const created = await User.create({ ...input, passwordHash, role: ROLES.STORE_MANAGER, emailVerified: true });
  const manager = await User.findById(created._id).select('+addresses');
  if (!manager) throw AppError.internal('Failed to load created store manager', 'MANAGER_LOAD_FAILED');
  return sanitizeUser(manager);
}

export async function listUsers(): Promise<Record<string, unknown>[]> {
  const users = await User.find().select('-passwordHash -refreshTokenHash').lean();
  return users.map((user) => ({ ...user, id: user._id.toString() }));
}

export async function updateUserByAdmin(userId: string, patch: { name?: string; isActive?: boolean; role?: Role }): Promise<Record<string, unknown>> {
  await User.findByIdAndUpdate(userId, { $set: patch }, { new: true, runValidators: true });
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  return sanitizeUser(user);
}
