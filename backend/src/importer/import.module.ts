import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import databaseConfig from '../common/config/database.config.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { GeographyImporter } from './geography/importer.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      load: [databaseConfig],
    }),
    PrismaModule,
  ],
  providers: [GeographyImporter],
})
export class ImportModule {}
