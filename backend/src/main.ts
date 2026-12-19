import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';

import { AppModule } from './app.module.js';
import { configureHttp, httpOptions } from './http.config.js';
import type { EnvConfig } from './common/config/env.schema.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, httpOptions);
  configureHttp(app);

  const config = app.get(ConfigService<EnvConfig, true>);

  const port = config.get('PORT', { infer: true });
  const host = config.get('MAIN_BIND_HOST', { infer: true });

  await app.listen(port, host);

  console.log(`Server started on port ${port}`);
}

await bootstrap();
