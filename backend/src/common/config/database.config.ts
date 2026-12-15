import { registerAs } from '@nestjs/config';
import { getRequiredEnv } from './env.utils.js';

export default registerAs('database', () => ({
  user: getRequiredEnv('POSTGRES_USER'),
  password: getRequiredEnv('POSTGRES_PASSWORD'),
  db: getRequiredEnv('POSTGRES_DB'),
  connUrl: getRequiredEnv('DATABASE_URL'),
}));
