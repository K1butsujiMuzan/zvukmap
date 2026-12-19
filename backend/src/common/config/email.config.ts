import { registerAs } from '@nestjs/config';

export default registerAs('email', () => ({
  host: process.env.EMAIL_HOST?.trim() || undefined,
  port: Number(process.env.EMAIL_PORT ?? 465),
  secure: (process.env.EMAIL_SECURE ?? 'true') === 'true',

  user: process.env.EMAIL_USER?.trim() || undefined,
  password: process.env.EMAIL_PASSWORD || undefined,
  from: process.env.EMAIL_FROM?.trim() || undefined,
}));
