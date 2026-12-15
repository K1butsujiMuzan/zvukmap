import { registerAs } from '@nestjs/config';
import { getRequiredEnv } from './env.utils.js';

export default registerAs('email', () => ({
  host: getRequiredEnv('EMAIL_HOST'),
  port: Number(process.env.EMAIL_PORT ?? 465),
  secure: (process.env.EMAIL_SECURE ?? 'true') === 'true',

  user: getRequiredEnv('EMAIL_USER'),
  password: getRequiredEnv('EMAIL_PASSWORD'),
  from: getRequiredEnv('EMAIL_FROM'),
}));
