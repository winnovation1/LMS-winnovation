import { config } from 'dotenv';
import path from 'node:path';

const envFile =
  process.env.NODE_ENV === 'production'
    ? '.env.production'
    : process.env.NODE_ENV === 'test'
      ? '.env.test'
      : '.env.local';

// Load from cwd, apps/server, or the monorepo root. npm workspace scripts run
// with cwd = apps/server, so the repo-root env files must be checked via
// '../..'. dotenv never overrides, so earlier entries win.
for (const p of [
  path.resolve(process.cwd(), envFile),
  path.resolve(process.cwd(), 'apps/server', envFile),
  path.resolve(process.cwd(), '../..', envFile),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'apps/server', '.env'),
  path.resolve(process.cwd(), '../..', '.env'),
]) {
  config({ path: p });
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  redisUrl: required('REDIS_URL'),
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessExpiry: process.env.JWT_ACCESS_EXPIRY ?? '15m',
    refreshSecret: required('JWT_REFRESH_SECRET'),
    refreshExpiry: process.env.JWT_REFRESH_EXPIRY ?? '30d',
  },
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  // CORS allow-list. CLIENT_ORIGIN may list several origins, comma-separated
  // (e.g. localhost plus a LAN address or HTTPS tunnel while testing on a phone).
  clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  razorpay: {
    keyId: required('RAZORPAY_KEY_ID'),
    keySecret: required('RAZORPAY_KEY_SECRET'),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET ?? '',
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY ?? '',
    model: process.env.GEMINI_MODEL ?? 'gemini-3.8-flash',
  },
  smtp: {
    host: process.env.SMTP_HOST?.trim() ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE.toLowerCase() === 'true'
      : Number(process.env.SMTP_PORT ?? 587) === 465,
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    fromEmail: process.env.SMTP_FROM_EMAIL?.trim() ?? '',
    replyTo: process.env.SMTP_REPLY_TO?.trim() || process.env.CONTACT_EMAIL?.trim() || '',
  },
  // Certificate QR codes / verification links point at the CLIENT app's
  // public /verify/:token page (not the API). Validated, with a local-only
  // development fallback, in modules/certificates/verificationUrl.ts.
  // PUBLIC_APP_URL is the older name and still works.
  // Empty counts as unset, so a blank PUBLIC_VERIFY_BASE_URL= line still falls
  // back to the older PUBLIC_APP_URL name.
  publicVerifyBaseUrl:
    process.env.PUBLIC_VERIFY_BASE_URL?.trim() || process.env.PUBLIC_APP_URL?.trim() || '',
  testPanel: {
    publicUrl: (process.env.TEST_PANEL_PUBLIC_URL?.trim() || process.env.PUBLIC_APP_URL?.trim() || process.env.PUBLIC_VERIFY_BASE_URL?.trim() || process.env.CLIENT_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:5173').replace(/\/+$/, ''),
    invitationTtlHours: Math.min(720, Math.max(1, Number(process.env.TEST_INVITATION_TTL_HOURS ?? 168) || 168)),
  },
};
