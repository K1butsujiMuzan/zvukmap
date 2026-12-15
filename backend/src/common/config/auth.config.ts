import { registerAs } from '@nestjs/config';
import { getRequiredEnv } from './env.utils.js';

export default registerAs('auth', () => ({
  secret: getRequiredEnv('BETTER_AUTH_SECRET'),
  url: getRequiredEnv('BETTER_AUTH_URL'),
  basePath: '/api/auth',
}));
