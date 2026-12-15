import { z } from 'zod';

const portSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Port must contain only digits')
  .transform(Number)
  .pipe(z.number().int().min(1).max(65535));

const requiredStringSchema = z.string().trim().min(1, 'Field is required');

const urlSchema = z.string().trim().url('Must be a valid URL');

const booleanSchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  PORT: portSchema.default(5000),

  MAIN_BIND_HOST: requiredStringSchema.default('0.0.0.0'),

  APP_CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:8080')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(urlSchema).min(1)),

  SWAGGER_ENABLED: booleanSchema.optional(),

  DATABASE_URL: urlSchema,

  BETTER_AUTH_SECRET: z
    .string()
    .min(32, 'Secret must contain at least 32 characters'),

  BETTER_AUTH_URL: urlSchema,

  EMAIL_PORT: portSchema.default(465),
  EMAIL_SECURE: booleanSchema.default(true),
});

export type EnvConfig = z.infer<typeof envSchema>;
