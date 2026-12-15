import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  name: process.env.APP_NAME ?? 'Backend',

  mainPort: Number(process.env.PORT ?? 5000),

  nodeEnv: process.env.NODE_ENV ?? 'development',

  mainBindHost: process.env.MAIN_BIND_HOST ?? '0.0.0.0',

  corsOrigins: (
    process.env.APP_CORS_ORIGINS ??
    'http://localhost:3000,http://localhost:8080'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  swaggerEnabled:
    process.env.SWAGGER_ENABLED !== undefined
      ? process.env.SWAGGER_ENABLED === 'true'
      : process.env.NODE_ENV !== 'production',
}));
