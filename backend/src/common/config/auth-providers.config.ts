import { registerAs } from '@nestjs/config';
import { getRequiredEnv } from './env.utils.js';

export default registerAs('authProviders', () => ({
  googleId: getRequiredEnv('GOOGLE_CLIENT_ID'),
  googleSecret: getRequiredEnv('GOOGLE_CLIENT_SECRET'),

  githubId: getRequiredEnv('GITHUB_CLIENT_ID'),
  githubSecret: getRequiredEnv('GITHUB_CLIENT_SECRET'),
}));
