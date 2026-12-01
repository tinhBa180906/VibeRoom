import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

function parseAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

const clientOriginsSchema = z
  .string()
  .default('http://localhost:5173')
  .transform(parseAllowedOrigins)
  .refine(
    (origins) =>
      origins.length > 0 &&
      origins.every((o) => {
        try {
          new URL(o);
          return true;
        } catch {
          return false;
        }
      }),
    { message: 'CLIENT_URL phải chứa một hoặc nhiều URL hợp lệ (cách nhau bằng dấu phẩy)' },
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL là biến môi trường bắt buộc'),
  DIRECT_URL: z.string().min(1, 'DIRECT_URL là biến môi trường bắt buộc'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET phải có ít nhất 32 ký tự'),
  JWT_EXPIRES_IN: z.string().min(1).default('7d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  ALLOWED_ORIGINS: clientOriginsSchema,
  GOOGLE_CLIENT_ID: z.string().optional(),
  SOUNDCLOUD_CLIENT_ID: z.string().trim().optional(),
  REDIS_URL: z.string().optional(),
  HOST_DISCONNECT_GRACE_MS: z.coerce.number().int().positive().default(30_000),
  EMPTY_ROOM_CLOSE_MS: z.coerce.number().int().positive().default(300_000),
  PLAYER_ERROR_SKIP_MS: z.coerce.number().int().positive().default(3_000),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
});

const clientUrlRaw = process.env.CLIENT_URL ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173';

const rawEnv = {
  ...process.env,
  CLIENT_URL: clientUrlRaw,
  ALLOWED_ORIGINS: clientUrlRaw,
};

const parsed = envSchema.safeParse(rawEnv);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Cấu hình biến môi trường không hợp lệ: ${issues}`);
}

export const env = parsed.data;

export function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  return env.ALLOWED_ORIGINS.includes(normalized);
}
