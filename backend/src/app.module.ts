import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from './common/config/env.validation.js';
import appConfig from './common/config/app.config.js';
import databaseConfig from './common/config/database.config.js';
import authConfig from './common/config/auth.config.js';
import authProvidersConfig from './common/config/auth-providers.config.js';
import emailConfig from './common/config/email.config.js';
import { AuthModule } from '@auth/auth.module.js';
import { AuthModule as BetterAuthModule } from '@thallesp/nestjs-better-auth';
import { AuthService } from '@auth/auth.service.js';
import { MapModule } from './map/map.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ToursModule } from './tours/tours.module.js';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate,
      load: [
        appConfig,
        databaseConfig,
        authConfig,
        authProvidersConfig,
        emailConfig,
      ],
    }),
    AuthModule,
    MapModule,
    CatalogModule,
    ToursModule,

    BetterAuthModule.forRootAsync({
      imports: [AuthModule],
      inject: [AuthService],
      useFactory: (authService: AuthService) => ({
        auth: authService.auth,
        disableTrustedOriginsCors: true,
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
