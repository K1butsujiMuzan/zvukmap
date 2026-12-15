import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { ArtistDetailController } from './artist-detail.controller.js';
import { ArtistDetailService } from './artist-detail.service.js';
import { ArtistMusicService } from './artist-music.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [CatalogController, ArtistDetailController],
  providers: [CatalogService, ArtistDetailService, ArtistMusicService],
})
export class CatalogModule {}
