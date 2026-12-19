import { registerAs } from '@nestjs/config';
import { getRequiredEnv } from './env.utils.js';

export default registerAs('database', () => ({
  connUrl: getRequiredEnv('DATABASE_URL'),
}));
