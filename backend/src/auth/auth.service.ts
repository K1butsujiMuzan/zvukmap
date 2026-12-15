import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { twoFactor } from 'better-auth/plugins';

import { PrismaService } from '../prisma/prisma.service.js';

import appConfig from '../common/config/app.config.js';
import authConfig from '../common/config/auth.config.js';
import authProvidersConfig from '../common/config/auth-providers.config.js';

@Injectable()
export class AuthService {
  public readonly auth;

  constructor(
    @Inject(appConfig.KEY)
    private readonly appSettings: ConfigType<typeof appConfig>,

    @Inject(authConfig.KEY)
    private readonly authSettings: ConfigType<typeof authConfig>,

    @Inject(authProvidersConfig.KEY)
    private readonly authProvidersSettings: ConfigType<
      typeof authProvidersConfig
    >,

    private readonly prisma: PrismaService,
  ) {
    this.auth = betterAuth({
      database: prismaAdapter(this.prisma, {
        provider: 'postgresql',
      }),

      secret: this.authSettings.secret,
      baseURL: this.authSettings.url,
      basePath: this.authSettings.basePath,

      emailAndPassword: {
        enabled: true,
      },

      trustedOrigins: [...this.appSettings.corsOrigins, this.authSettings.url],

      socialProviders: {
        google: {
          clientId: this.authProvidersSettings.googleId,
          clientSecret: this.authProvidersSettings.googleSecret,
        },

        github: {
          clientId: this.authProvidersSettings.githubId,
          clientSecret: this.authProvidersSettings.githubSecret,
        },
      },

      plugins: [
        twoFactor({
          issuer: this.appSettings.name,
          allowPasswordless: false,

          otpOptions: {
            sendOTP: async ({ user, otp }) => {
              console.log('Сделвть отправку писем');
            },
          },
        }),
      ],
    });
  }
}
