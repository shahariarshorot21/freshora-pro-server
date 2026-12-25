import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { closeBetterAuth, getBetterAuth } from '../config/betterAuth.js';
import { ROLES } from '../constants/index.js';
import { User } from '../models/User.js';

function requiredEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`Set one of these environment variables before seeding: ${names.join(', ')}`);
}

const ADMIN_USER = {
  name: process.env.ADMIN_NAME?.trim() || 'FresHora Admin',
  email: requiredEnv(['ADMIN_EMAIL']).toLowerCase(),
  phone: process.env.ADMIN_PHONE?.trim() || undefined,
  // Uses ADMIN_PASSWORD or the existing SEED_MANAGER_PASSWORD from local env.
  password: requiredEnv(['ADMIN_PASSWORD', 'SEED_MANAGER_PASSWORD']),
};

async function upsertAdmin() {
  const passwordHash = await bcrypt.hash(ADMIN_USER.password, 10);
  const candidates = await User.find({ email: { $type: 'string' } }).select('+passwordHash');
  const match = candidates.find((candidate) => candidate.email.trim().toLowerCase() === ADMIN_USER.email);

  if (!match) {
    try {
      await getBetterAuth().api.signUpEmail({
        body: {
          name: ADMIN_USER.name,
          email: ADMIN_USER.email,
          password: ADMIN_USER.password,
          phone: ADMIN_USER.phone,
          role: ROLES.ADMIN,
        },
      });
    } catch {
      // Continue to local upsert; local credentials remain the source of truth for admin recovery.
    }
    await User.updateOne(
      { email: ADMIN_USER.email },
      {
        $set: {
          name: ADMIN_USER.name,
          phone: ADMIN_USER.phone,
          role: ROLES.ADMIN,
          isActive: true,
          emailVerified: true,
          passwordHash,
        },
        $setOnInsert: { email: ADMIN_USER.email },
      },
      { upsert: true },
    );
  } else {
    // Repair corrupted email whitespace (e.g. trailing newline) and restore admin access.
    await User.updateOne(
      { _id: match._id },
      {
        $set: {
          email: ADMIN_USER.email,
          name: ADMIN_USER.name,
          phone: ADMIN_USER.phone,
          role: ROLES.ADMIN,
          isActive: true,
          emailVerified: true,
          passwordHash,
        },
      },
    );
  }

  console.log('Admin account seeded/repaired using ADMIN_EMAIL.');
}

async function seedUsers() {
  await connectDatabase();
  await upsertAdmin();
}

seedUsers()
  .catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBetterAuth().catch(() => undefined);
    await disconnectDatabase().catch(() => undefined);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => undefined);
    }
  });
