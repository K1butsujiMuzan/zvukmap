import { ValidationPipe } from '@nestjs/common';
import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { EnvConfig } from './common/config/env.schema.js';

// The auth adapter parses Nest request bodies and leaves its own requests intact.
export const httpOptions = {
  bodyParser: false,
} satisfies NestApplicationOptions;

export function configureHttp(app: INestApplication): void {
  const config = app.get(ConfigService<EnvConfig, true>);
  app.enableCors({
    origin: config.get('APP_CORS_ORIGINS', { infer: true }),
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerEnabled =
    config.get('SWAGGER_ENABLED', { infer: true }) ??
    config.get('NODE_ENV', { infer: true }) !== 'production';

  if (swaggerEnabled) {
    const authUrl = config.get('BETTER_AUTH_URL', { infer: true });
    const cookieName = authUrl.startsWith('https://')
      ? '__Secure-better-auth.session_token'
      : 'better-auth.session_token';
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Music Map API')
      .setVersion('1.0')
      .addCookieAuth(cookieName, undefined, 'session')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}
