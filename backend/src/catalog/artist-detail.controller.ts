import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';
import { ArtistReference } from '../map/map.dto.js';
import { ArtistDetail } from './artist-detail.dto.js';
import { ArtistDetailService } from './artist-detail.service.js';
import {
  ArtistRecordingsPage,
  ArtistReleaseGroupsPage,
  ArtistReleaseReference,
  ArtistReleasesPage,
  ArtistReleasesQuery,
  ArtistReleaseTracksPage,
  MusicPageQuery,
} from './artist-music.dto.js';
import { ArtistMusicService } from './artist-music.service.js';

@Controller('artists/:artistId')
@ApiTags('Catalog')
@AllowAnonymous()
@ApiBadRequestResponse({ description: 'Invalid identifier, query or cursor' })
@ApiNotFoundResponse({ description: 'Artist not found' })
export class ArtistDetailController {
  constructor(
    private readonly artists: ArtistDetailService,
    private readonly music: ArtistMusicService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get an artist from the local catalog' })
  @ApiOkResponse({ type: ArtistDetail })
  detail(@Param() { artistId }: ArtistReference) {
    return this.artists.detail(artistId);
  }

  @Get('release-groups')
  @ApiOperation({ summary: 'List release groups associated with an artist' })
  @ApiOkResponse({ type: ArtistReleaseGroupsPage })
  releaseGroups(
    @Param() { artistId }: ArtistReference,
    @Query() query: MusicPageQuery,
  ) {
    return this.music.releaseGroups(artistId, query);
  }

  @Get('releases')
  @ApiOperation({ summary: 'List releases associated with an artist' })
  @ApiOkResponse({ type: ArtistReleasesPage })
  releases(
    @Param() { artistId }: ArtistReference,
    @Query() query: ArtistReleasesQuery,
  ) {
    return this.music.releases(artistId, query);
  }

  @Get('recordings')
  @ApiOperation({ summary: 'List recordings with confirmed artist credits' })
  @ApiOkResponse({ type: ArtistRecordingsPage })
  recordings(
    @Param() { artistId }: ArtistReference,
    @Query() query: MusicPageQuery,
  ) {
    return this.music.recordings(artistId, query);
  }

  @Get('releases/:releaseId/tracks')
  @ApiOperation({
    summary: 'List tracks of a release associated with an artist',
  })
  @ApiOkResponse({ type: ArtistReleaseTracksPage })
  @ApiNotFoundResponse({
    description: 'Artist or associated release not found',
  })
  releaseTracks(
    @Param() { artistId, releaseId }: ArtistReleaseReference,
    @Query() query: MusicPageQuery,
  ) {
    return this.music.releaseTracks(artistId, releaseId, query);
  }
}
