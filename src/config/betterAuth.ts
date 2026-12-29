import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { MongoClient } from 'mongodb';
import env from './env.js';
import { ROLES } from '../constants/index.js';

function createAuth(client: MongoClient) {
  const baseUrl = env.betterAuthUrl.replace(/\/+$/, '');
  const localOrigins = env.isProduction
    ? []
    : ['http://localhost:3000', 'http://127.0.0.1:3000'];
  const origins = [
    ...env.CLIENT_URL.split(',').map((url) => url.trim()),
    baseUrl,
    ...localOrigins,
  ];

  return betterAuth({
    appName: 'FresHora',
    secret: env.betterAuthSecret,
    baseURL: `${baseUrl}/api/v1/auth/better`,
    trustedOrigins: origins,
    database: mongodbAdapter(client.db(process.env.DATABASE_NAME || undefined), {
      client,
      usePlural: true,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: false,
    },
    socialProviders: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        }
      : undefined,
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              role: ROLES.CUSTOMER,
              isActive: true,
            },
          }),
        },
        update: {
          // Never allow Better Auth's public update endpoint to change privileged fields.
          before: async (user) => {
            const { role: _role, isActive: _isActive, ...safe } = user;
            return { data: safe };
          },
        },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          input: false,
          returned: true,
          defaultValue: ROLES.CUSTOMER,
        },
        phone: {
          type: 'string',
          required: false,
          input: true,
          returned: true,
        },
        isActive: {
          type: 'boolean',
          required: false,
          input: false,
          returned: true,
          defaultValue: true,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
  });
}

export type FreshoraAuth = ReturnType<typeof createAuth>;

let client: MongoClient | null = null;
let auth: FreshoraAuth | null = null;

export function getBetterAuth(): FreshoraAuth {
  if (auth) return auth;
  client = new MongoClient(env.DATABASE_URL);
  auth = createAuth(client);
  return auth;
}

export async function closeBetterAuth(): Promise<void> {
  if (client) await client.close();
  client = null;
  auth = null;
}
