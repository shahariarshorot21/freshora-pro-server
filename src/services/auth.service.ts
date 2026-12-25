import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { fromNodeHeaders } from 'better-auth/node';
import mongoose from 'mongoose';
import type { IncomingHttpHeaders } from 'node:http';
import env from '../config/env.js';
import { getBetterAuth } from '../config/betterAuth.js';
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
  sessionToken?: string;
  setCookie?: string[];
}

type AuthCallResult<T> = { response: T; headers: Headers };

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function sanitizeUser(user: UserDocument): Record<string, unknown> {
  return {
    id: user._id.toString(),
    name: user.name,
    email: normalizeEmail(user.email),
    role: user.role,
    phone: user.phone,
    avatar: user.avatar,
    image: user.image ?? user.avatar?.url ?? null,
    emailVerified: user.emailVerified,
    addresses: user.addresses ?? [],
    managedStores: user.managedStores.map(String),
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function issueTokens(user: UserDocument): AuthTokens {
  const tokens: AuthTokens = {
    accessToken: signAccessToken(user._id.toString(), normalizeEmail(user.email), user.role),
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
  if (env.JWT_REFRESH_SECRET) tokens.refreshToken = signRefreshToken(user._id.toString(), normalizeEmail(user.email), user.role);
  return tokens;
}

function cookiesFrom(headers: Headers): string[] {
  return typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
}

function errorDetails(error: unknown): { status: number; message: string; code: string } {
  const candidate = error as { status?: unknown; statusCode?: unknown; body?: { message?: unknown; code?: unknown }; message?: unknown };
  const message = typeof candidate?.body?.message === 'string'
    ? candidate.body.message
    : typeof candidate?.message === 'string' ? candidate.message : 'Authentication failed';
  const code = typeof candidate?.body?.code === 'string' ? candidate.body.code : 'AUTH_FAILED';
  const status = typeof candidate?.status === 'number'
    ? candidate.status
    : typeof candidate?.statusCode === 'number' ? candidate.statusCode : 401;
  return { status, message, code };
}

function authError(error: unknown): AppError {
  const details = errorDetails(error);
  return new AppError(details.status, details.message, details.code);
}

async function loadUser(userId: string): Promise<UserDocument> {
  const user = await User.findById(userId).select('+addresses');
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  return user;
}

/**
 * Finds a user by trimmed lowercase email and repairs legacy records whose
 * stored email contains accidental whitespace/newlines (a known cause of
 * failed admin logins).
 */
async function findUserByNormalizedEmail(email: string): Promise<UserDocument | null> {
  const normalized = normalizeEmail(email);
  const exact = await User.findOne({ email: normalized }).select('+passwordHash +addresses');
  if (exact) return exact;

  const candidates = await User.find({ email: { $type: 'string' } }).select('+passwordHash +addresses');
  const match = candidates.find((candidate) => normalizeEmail(candidate.email) === normalized);
  if (!match) return null;
  if (match.email !== normalized) {
    await User.updateOne({ _id: match._id }, { $set: { email: normalized } });
    match.email = normalized;
  }
  return match;
}

const PUBLIC_REGISTRATION_ROLES = new Set<Role>([ROLES.CUSTOMER, ROLES.STORE_MANAGER]);

function resolvePublicRegistrationRole(role: unknown): Role {
  return typeof role === 'string' && PUBLIC_REGISTRATION_ROLES.has(role as Role)
    ? role as Role
    : ROLES.CUSTOMER;
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role?: Role;
}): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  if (await findUserByNormalizedEmail(email)) throw AppError.conflict('Email is already registered', 'EMAIL_EXISTS');
  const role = resolvePublicRegistrationRole(input.role);
  const result = await getBetterAuth().api.signUpEmail({
    body: {
      name: input.name,
      email,
      password: input.password,
      phone: input.phone,
      role,
    },
    returnHeaders: true,
  }) as unknown as AuthCallResult<{ token: string | null; user: { id: string } }>;
  const user = await loadUser(result.response.user.id);
  if (user.role !== role) {
    await User.updateOne({ _id: user._id }, { $set: { role } });
    user.role = role;
  }
  return {
    user: sanitizeUser(user),
    tokens: issueTokens(user),
    sessionToken: result.response.token ?? undefined,
    setCookie: cookiesFrom(result.headers),
  };
}

export async function loginUser(email: string, password: string): Promise<AuthResult> {
  const normalizedEmail = normalizeEmail(email);
  // Repair any legacy user record whose email contains stray whitespace/newlines
  // before delegating to Better Auth, so admin accounts can sign in normally.
  const existingUser = await findUserByNormalizedEmail(normalizedEmail);
  if (existingUser && !existingUser.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');

  let result: AuthCallResult<{ token: string; user: { id: string } }> | undefined;
  let betterAuthError: unknown;
  try {
    result = await getBetterAuth().api.signInEmail({
      body: { email: normalizedEmail, password },
      returnHeaders: true,
    }) as unknown as AuthCallResult<{ token: string; user: { id: string } }>;
  } catch (error) {
    betterAuthError = error;
  }

  if (result) {
    const user = await loadUser(result.response.user.id);
    if (!user.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
    return {
      user: sanitizeUser(user),
      tokens: issueTokens(user),
      sessionToken: result.response.token,
      setCookie: cookiesFrom(result.headers),
    };
  }

  // Backward compatibility for accounts created before Better Auth was introduced.
  if (!existingUser || !existingUser.isActive || !existingUser.passwordHash) throw authError(betterAuthError);
  if (!await bcrypt.compare(password, existingUser.passwordHash)) throw authError(betterAuthError);
  return { user: sanitizeUser(existingUser), tokens: issueTokens(existingUser) };
}

export async function loginWithGoogle(idToken: string): Promise<AuthResult> {
  const token = typeof idToken === 'string' ? idToken.trim() : '';
  if (!token) {
    throw AppError.badRequest('Google ID token is required', 'GOOGLE_ID_TOKEN_REQUIRED');
  }

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    try {
      const result = await getBetterAuth().api.signInSocial({
        body: {
          provider: 'google',
          idToken: { token },
          callbackURL: env.CLIENT_URL.split(',')[0].trim(),
          disableRedirect: true,
        },
        returnHeaders: true,
      }) as unknown as AuthCallResult<{ token?: string; user?: { id: string } }>;
      if (result.response.user?.id) {
        const user = await loadUser(result.response.user.id);
        if (!user.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
        return {
          user: sanitizeUser(user),
          tokens: issueTokens(user),
          sessionToken: result.response.token,
          setCookie: cookiesFrom(result.headers),
        };
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
    }
  }

  if (!googleClient) throw AppError.internal('Google OAuth is not configured', 'GOOGLE_OAUTH_NOT_CONFIGURED');
  const ticket = await googleClient.verifyIdToken({ idToken: token, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.email || !payload.email_verified) {
    throw AppError.unauthorized('Google account email is not verified', 'GOOGLE_EMAIL_UNVERIFIED');
  }

  const normalizedEmail = normalizeEmail(payload.email);
  let user = await User.findOne({ googleId: payload.sub }).select('+addresses')
    ?? await findUserByNormalizedEmail(normalizedEmail);
  if (!user) {
    user = await User.create({
      name: payload.name ?? normalizedEmail.split('@')[0],
      email: normalizedEmail,
      googleId: payload.sub,
      emailVerified: true,
      role: ROLES.CUSTOMER,
      avatar: { url: payload.picture ?? '' },
      image: payload.picture,
    });
  } else if (!user.googleId) {
    user.googleId = payload.sub;
    user.emailVerified = true;
    if (!user.image && payload.picture) user.image = payload.picture;
    await user.save();
  } else if (user.googleId !== payload.sub) {
    throw AppError.conflict('Email is registered with another authentication method', 'EMAIL_CONFLICT');
  }
  if (!user.isActive) throw AppError.unauthorized('Account is inactive', 'ACCOUNT_INACTIVE');
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function logoutUser(headers: IncomingHttpHeaders): Promise<string[]> {
  const result = await getBetterAuth().api.signOut({
    headers: fromNodeHeaders(headers),
    returnHeaders: true,
  }) as unknown as AuthCallResult<unknown>;
  return cookiesFrom(result.headers);
}

export async function rotateRefreshToken(token: string): Promise<AuthResult> {
  const payload = verifyRefreshToken(token);
  const user = await User.findById(payload.userId).select('+addresses');
  if (!user || !user.isActive) throw AppError.unauthorized('Account not found or inactive', 'INVALID_ACCOUNT');
  return { user: sanitizeUser(user), tokens: issueTokens(user) };
}

export async function getProfile(userId: string): Promise<Record<string, unknown>> {
  return sanitizeUser(await loadUser(userId));
}

export async function updateProfile(userId: string, input: { name?: string; phone?: string; avatarUrl?: string }): Promise<Record<string, unknown>> {
  const update: Record<string, unknown> = {};
  if (input.name) update.name = input.name;
  if (input.phone) update.phone = input.phone;
  if (input.avatarUrl) {
    update.avatar = { url: input.avatarUrl };
    update.image = input.avatarUrl;
  }
  await User.findByIdAndUpdate(userId, { $set: update }, { new: true, runValidators: true });
  return sanitizeUser(await loadUser(userId));
}

export async function addAddress(userId: string, address: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await loadUser(userId);
  const parsed = addressSchema.safeParse(address);
  if (!parsed.success) throw AppError.badRequest('Invalid address', 'INVALID_ADDRESS', parsed.error.issues);
  if (parsed.data.isDefault) user.addresses.forEach((item) => { item.isDefault = false; });
  user.addresses.push(parsed.data);
  await user.save();
  return sanitizeUser(user);
}

export async function updateAddress(userId: string, addressId: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await loadUser(userId);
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
  const user = await loadUser(userId);
  const address = user.addresses.find((item) => item._id?.toString() === addressId);
  if (!address) throw AppError.notFound('Address not found', 'ADDRESS_NOT_FOUND');
  user.addresses = user.addresses.filter((item) => item._id?.toString() !== addressId);
  await user.save();
  return sanitizeUser(user);
}

export async function createStoreManager(input: { name: string; email: string; password: string; phone?: string }): Promise<Record<string, unknown>> {
  const email = normalizeEmail(input.email);
  if (await findUserByNormalizedEmail(email)) throw AppError.conflict('Email is already registered', 'EMAIL_EXISTS');
  await getBetterAuth().api.signUpEmail({
    body: {
      name: input.name,
      email,
      password: input.password,
      phone: input.phone,
      role: ROLES.STORE_MANAGER,
    },
  });
  await User.updateOne(
    { email },
    { $set: { role: ROLES.STORE_MANAGER, emailVerified: true, isActive: true } },
  );
  const manager = await User.findOne({ email }).select('+addresses');
  if (!manager) throw AppError.internal('Failed to load created store manager', 'MANAGER_LOAD_FAILED');
  return sanitizeUser(manager);
}

export async function listUsers(): Promise<Record<string, unknown>[]> {
  const users = await User.find().select('-passwordHash -refreshTokenHash').lean();
  return users.map((user) => ({ ...user, id: user._id.toString() }));
}

export async function updateUserByAdmin(
  userId: string,
  patch: { name?: string; isActive?: boolean; role?: Role },
  actorUserId?: string,
): Promise<Record<string, unknown>> {
  const target = await User.findById(userId);
  if (!target) throw AppError.notFound('User not found', 'USER_NOT_FOUND');

  if (actorUserId && target._id.toString() === actorUserId) {
    if (patch.isActive === false) throw AppError.badRequest('You cannot block your own admin account', 'CANNOT_BLOCK_SELF');
    if (patch.role && patch.role !== target.role) throw AppError.badRequest('You cannot change your own role', 'CANNOT_CHANGE_OWN_ROLE');
  }

  const removingAdmin = target.role === ROLES.ADMIN && (patch.role ? patch.role !== ROLES.ADMIN : false);
  const deactivatingAdmin = target.role === ROLES.ADMIN && patch.isActive === false;
  if (removingAdmin || deactivatingAdmin) {
    const otherAdmins = await User.countDocuments({ role: ROLES.ADMIN, isActive: true, _id: { $ne: target._id } });
    if (otherAdmins === 0) throw AppError.badRequest('At least one active admin account is required', 'LAST_ADMIN_REQUIRED');
  }

  await User.findByIdAndUpdate(userId, { $set: patch }, { new: true, runValidators: true });
  if (patch.isActive === false && mongoose.connection.db) {
    // Invalidate existing Better Auth sessions immediately when blocking a user.
    // Better Auth stores userId as an ObjectId, so match both ObjectId and string forms.
    const sessionFilter: Record<string, unknown>[] = [{ userId }];
    if (mongoose.Types.ObjectId.isValid(userId)) {
      sessionFilter.push({ userId: new mongoose.Types.ObjectId(userId) });
    }
    await mongoose.connection.db.collection('sessions').deleteMany({ $or: sessionFilter });
  }
  return sanitizeUser(await loadUser(userId));
}